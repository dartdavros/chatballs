from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from chatballs.events.context import get_correlation_id
from chatballs.events.models import EventOwnership, OutboxEvent, OutboxStatus
from chatballs.events.outbox_admission import consumer_transaction
from chatballs.identity.models import OrganizationMembership
from chatballs.tenancy.context import TenantActorKind, TenantContext
from chatballs.tenancy.lookup import load_organization

# Где живёт outbox. Захват идёт по всем организациям сразу, поэтому читает и
# отмечает события роль platform, а не app (chatballs.tenancy.routing).
OUTBOX_DB = "platform"


@dataclass(frozen=True)
class DomainEvent:
    aggregate_type: str
    aggregate_id: str
    event_type: str
    payload: dict[str, Any]
    tenant_context: TenantContext | None = None


def enqueue_event(event: DomainEvent, *, available_at: datetime | None = None) -> OutboxEvent:
    """Поставить событие в outbox. `available_at` — не раньше какого момента его брать."""
    context = event.tenant_context
    return OutboxEvent.objects.create(
        # Отложенное событие ждёт в том же поле, что и повтор после сбоя.
        **({"next_attempt_at": available_at} if available_at is not None else {}),
        aggregate_type=event.aggregate_type,
        aggregate_id=event.aggregate_id,
        event_type=event.event_type,
        payload=event.payload,
        ownership=EventOwnership.TENANT if context is not None else EventOwnership.PLATFORM,
        organization=context.organization if context is not None else None,
        membership=context.membership if context is not None else None,
        actor_user=context.actor_user if context is not None else None,
        actor_kind=context.actor_kind if context is not None else "",
        correlation_id=context.correlation_id if context is not None else get_correlation_id(),
    )


def tenant_context_for_event(event: OutboxEvent) -> TenantContext | None:
    if event.ownership == EventOwnership.PLATFORM:
        if event.organization_id or event.membership_id:
            raise ValueError("Platform event cannot carry tenant ownership")
        return None
    if event.organization_id is None:
        raise ValueError("Tenant event has no organization")
    organization = load_organization(event.organization_id)
    if organization is None:
        raise ValueError("Tenant event organization does not exist")
    try:
        actor_kind = TenantActorKind(event.actor_kind)
    except ValueError as error:
        raise ValueError("Tenant event has invalid actor kind") from error
    resource_context = TenantContext.for_resource(
        organization,
        actor_kind=actor_kind,
        correlation_id=event.correlation_id,
    )
    from chatballs.tenancy.database import tenant_atomic

    with tenant_atomic(resource_context):
        membership = None
        actor_user = None
        if event.membership_id is not None:
            membership = OrganizationMembership.objects.select_related(
                "user", "organization"
            ).get(
                pk=event.membership_id,
                organization=organization,
                blocked_at__isnull=True,
                user__is_active=True,
            )
            actor_user = membership.user
            if event.actor_user_id not in {None, membership.user_id}:
                raise ValueError("Tenant event actor does not match membership")
        elif event.actor_user_id is not None:
            actor_user = event.actor_user
        if actor_kind == TenantActorKind.HUMAN and membership is None:
            raise ValueError("Human tenant event has no membership")
        return TenantContext(
            organization=organization,
            membership=membership,
            actor_user=actor_user,
            actor_kind=actor_kind,
            correlation_id=event.correlation_id,
        )


# После стольких неудач событие уходит в DEAD_LETTER и больше не повторяется.
MAX_OUTBOX_ATTEMPTS = 5


def _owned_claim(event):
    return OutboxEvent.objects.using(OUTBOX_DB).filter(
        pk=event.pk, status=OutboxStatus.PROCESSING, next_attempt_at=event.next_attempt_at,
    )


def mark_processed(event: OutboxEvent) -> bool:
    with consumer_transaction(OUTBOX_DB):
        return bool(_owned_claim(event).update(status=OutboxStatus.PROCESSED, processed_at=timezone.now()))


def mark_retry(event: OutboxEvent, error: str, max_attempts: int = MAX_OUTBOX_ATTEMPTS) -> bool:
    attempts = event.attempts + 1
    with consumer_transaction(OUTBOX_DB):
        return bool(_owned_claim(event).update(
            attempts=attempts, last_error=error,
            status=OutboxStatus.DEAD_LETTER if attempts >= max_attempts else OutboxStatus.FAILED,
            next_attempt_at=timezone.now() + timedelta(seconds=min(300, 2**attempts)),
        ))


# Сколько событию отведено на обработку. Роль событий работает в нескольких
# процессах, и взятое в работу событие не должно достаться второму; но и
# пропасть навсегда, если процесс упал посреди обработки, оно тоже не должно.
# Срок хранится в `next_attempt_at`: у поля ровно этот смысл — «не раньше».
PROCESSING_LEASE_SECONDS = 300


def claim_next_outbox_event(*, lease_seconds: int = PROCESSING_LEASE_SECONDS) -> OutboxEvent | None:
    """Взять следующее событие в работу.

    События одного объекта идут строго по очереди: пока по агрегату есть
    событие в работе, следующее не выдаётся. Иначе два ответа AI одному
    диалогу считались бы параллельно и приезжали клиенту вперемешку.
    """
    now = timezone.now()
    earlier = Q(created_at__lt=OuterRef("created_at")) | Q(
        created_at=OuterRef("created_at"), id__lt=OuterRef("id")
    )
    # A row locked by another consumer can still appear PENDING in our
    # snapshot. Do not skip past that row to a second event of the same
    # aggregate. A future scheduled event first becomes eligible when due.
    blocking = OutboxEvent.objects.using(OUTBOX_DB).filter(
        aggregate_type=OuterRef("aggregate_type"),
        aggregate_id=OuterRef("aggregate_id"),
    ).filter(
        Q(status=OutboxStatus.PROCESSING)
        | (earlier & (Q(status=OutboxStatus.FAILED)
                      | Q(status=OutboxStatus.PENDING, next_attempt_at__lte=now)))
    )
    with consumer_transaction(OUTBOX_DB):
        event = (
            OutboxEvent.objects.using(OUTBOX_DB).select_for_update(skip_locked=True)
            .filter(
                status__in=[OutboxStatus.PENDING, OutboxStatus.FAILED],
                next_attempt_at__lte=now,
            )
            .filter(~Exists(blocking))
            .order_by("next_attempt_at", "created_at", "id")
            .first()
        )
        if event is None:
            return None
        event.status = OutboxStatus.PROCESSING
        event.next_attempt_at = now + timedelta(seconds=lease_seconds)
        event.save(using=OUTBOX_DB, update_fields=["status", "next_attempt_at"])
        return event


def release_stale_processing() -> int:
    """Вернуть в очередь события, взятые в работу и не доведённые до конца.

    Процесс мог упасть или его перезапустили между `claim` и записью
    результата. Без возврата такое событие остаётся `PROCESSING` навсегда — а
    вместе с ним встаёт и весь агрегат, потому что следующие события того же
    объекта ждут его.
    """
    with consumer_transaction(OUTBOX_DB):
        return (
            OutboxEvent.objects.using(OUTBOX_DB)
            .filter(status=OutboxStatus.PROCESSING, next_attempt_at__lte=timezone.now())
            .update(status=OutboxStatus.PENDING)
        )
