"""Расписание опроса подключений: срок следующего опроса и временное право обработки.

Состояние опроса живёт в базе, а не в памяти процесса: срок следующего опроса
позволяет запускать несколько обработчиков, право обработки — не опрашивать одно
подключение дважды и не записывать курсор обработчику, который уже потерял право.

Сетевой опрос выполняется МЕЖДУ короткими транзакциями: право выдаётся одной
транзакцией, снимается другой. Иначе медленный запрос к провайдеру держал бы
транзакцию и блокировки открытыми.
"""

from __future__ import annotations

from datetime import timedelta
from uuid import uuid4

from django.db.models import Q, QuerySet
from django.utils import timezone

from chatballs.conversations import transports
from chatballs.integrations.models import Integration
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic

# Обычный ритм опроса: подключение берётся не чаще, чем раз в этот срок.
POLL_INTERVAL_SECONDS = 3
# Право обработки с запасом покрывает сетевой запрос и приём пачки. Если
# обработчик умер, подключение вернётся в работу по истечении срока.
POLL_LEASE_SECONDS = 60
# Подключение с ошибкой не должно занимать обработчик на каждом цикле.
POLL_RETRY_SECONDS = 30


def new_owner() -> str:
    """Имя обработчика для временного права. Процессы не делят его между собой."""
    return uuid4().hex


def available(now=None) -> Q:
    """Подключения, которые можно взять: срок подошёл и право обработки свободно.

    Условие по праву обязательно: иначе занятое подключение забрал бы второй
    обработчик, ведь срок следующего опроса при взятии права не меняется.
    """
    moment = now or timezone.now()
    return (Q(poll_due_at__isnull=True) | Q(poll_due_at__lte=moment)) & (
        Q(poll_lease_until__isnull=True) | Q(poll_lease_until__lte=moment)
    )


def held_by(owner: str, now=None) -> Q:
    """Право обработки принадлежит этому обработчику и ещё не истекло."""
    return Q(poll_lease_owner=owner, poll_lease_until__gt=now or timezone.now())


def claim(context: TenantContext, *, owner: str, eligible: QuerySet) -> Integration | None:
    """Взять одно подключение с подошедшим сроком под временное право обработки.

    Соседние обработчики пропускают занятые строки (skip_locked), поэтому взятие
    права не ждёт чужой опрос. `eligible` описывает, какие подключения вообще
    опрашиваются: это правило принадлежит поллеру.
    """
    now = timezone.now()
    with tenant_atomic(context):
        integration = (
            # Блокируем только свою строку: фильтр по каналу добавляет LEFT JOIN,
            # а FOR UPDATE на nullable-стороне outer join Postgres запрещает.
            eligible.select_for_update(of=("self",), skip_locked=True)
            .filter(available(now))
            .order_by("poll_due_at", "id")
            .first()
        )
        if integration is None:
            return None
        integration.poll_lease_owner = owner
        integration.poll_lease_until = now + timedelta(seconds=POLL_LEASE_SECONDS)
        integration.save(
            update_fields=["poll_lease_owner", "poll_lease_until", "updated_at"],
        )
        return integration


def advance(
    context: TenantContext,
    integration_id: int,
    *,
    owner: str,
    marker: str | None = None,
    retry: bool = False,
) -> bool:
    """Закрыть право обработки: записать курсор и назначить следующий опрос.

    Возвращает False, если право уже потеряно: тогда курсор не записывается,
    иначе обработчик сдвинул бы позицию по чужой пачке.
    """
    now = timezone.now()
    fields = {
        "poll_due_at": now + timedelta(seconds=POLL_RETRY_SECONDS if retry else POLL_INTERVAL_SECONDS),
        "poll_lease_owner": "",
        "poll_lease_until": None,
        "last_checked_at": now,
        "updated_at": now,
    }
    if marker is not None:
        fields["poll_marker"] = marker
    with tenant_atomic(context):
        updated = Integration.objects.filter(pk=integration_id).filter(held_by(owner, now)).update(**fields)
    return bool(updated)


def release(context: TenantContext, integration_id: int, *, owner: str, retry: bool = True) -> bool:
    """Отпустить подключение, ничего не приняв (право обработки не удержано)."""
    return advance(context, integration_id, owner=owner, marker=None, retry=retry)


def eligible_queryset(context: TenantContext, selected: set[int] | None) -> QuerySet:
    """Подключения, которые вообще опрашиваются в этой организации.

    Условия выражены в SQL, включая отсутствующие ключи JSON: `isnull` отличает
    «ключа нет» от «ключ равен другому значению», иначе фильтр отбрасывал бы
    подключения без ключа (NULL в SQL).
    """
    query = Integration.objects.filter(
        organization=context.organization,
        is_active=True,
        provider__in=transports.SUPPORTED_PROVIDERS,
    ).filter(
        Q(channel__isnull=False, channel__is_active=True)
        | Q(provider="EMAIL", kind="MESSENGER"),
    ).exclude(secret="").filter(
        # Сервисные боты уведомлений поллятся отдельно (notifications.binding).
        Q(config__purpose__isnull=True) | ~Q(config__purpose="notifications"),
        # Демо-подключения: токены ненастоящие, опрашивать нечего.
        Q(config__demoSeed__isnull=True) | Q(config__demoSeed=False),
    )
    if selected is not None:
        query = query.filter(id__in=selected)
    return query
