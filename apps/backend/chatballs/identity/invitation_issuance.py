from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone

from chatballs.events.services import DomainEvent, enqueue_event
from chatballs.identity.audit import record_audit_event
from chatballs.identity.group_models import EmployeeGroup
from chatballs.identity.models import (
    HumanUser,
    Organization,
    OrganizationInvitation,
    OrganizationMembership,
)
from chatballs.tenancy.context import TenantContext

# Приглашение существующего пользователя в организацию: письмо отправляет
# воркер по этому событию (identity.event_handlers).
MEMBERSHIP_INVITATION_REQUESTED = "identity.membership_invitation_requested"
# Приглашение владельца из платформенного провижининга:
# учётной записи может ещё не быть, тогда человек создаёт её по ссылке.
OWNER_INVITATION_REQUESTED = "organization.owner_invitation_requested"
MEMBERSHIP_INVITATION_TTL = timedelta(days=7)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@dataclass(frozen=True, slots=True)
class IssuedInvitation:
    invitation: OrganizationInvitation
    token: str


@transaction.atomic
def issue_invitation(
    *,
    organization: Organization,
    email: str,
    role: str,
    expires_at: datetime,
    created_by: OrganizationMembership | None,
    position_title: str = "",
    phone: str = "",
    group_ids: list[int] | None = None,
) -> IssuedInvitation:
    normalized_email = email.strip().lower()
    now = timezone.now()
    # Повторное приглашение на тот же адрес заменяет прежнее: старое письмо
    # перестаёт работать, а не живёт параллельно с новым.
    OrganizationInvitation.objects.filter(
        organization=organization,
        email__iexact=normalized_email,
        accepted_at__isnull=True,
        revoked_at__isnull=True,
    ).update(revoked_at=now)
    token = secrets.token_urlsafe(32)
    invitation = OrganizationInvitation.objects.create(
        organization=organization,
        email=normalized_email,
        role=role,
        token_hash=_token_hash(token),
        expires_at=expires_at,
        created_by=created_by,
        position_title=position_title,
        phone=phone,
        group_ids=list(group_ids or []),
    )
    return IssuedInvitation(invitation=invitation, token=token)


def refresh_invitation_token(invitation: OrganizationInvitation) -> str:
    """Новый токен взамен прежнего.

    Открытый токен нигде не хранится, а письмо уходит из воркера позже, чем
    приглашение выписано, — поэтому воркер выпускает токен сам, в момент
    отправки, и старый перестаёт действовать.
    """

    token = secrets.token_urlsafe(32)
    invitation.token_hash = _token_hash(token)
    invitation.save(update_fields=["token_hash"])
    return token


def invite_existing_user(
    *,
    organization: Organization,
    user: HumanUser,
    role: str,
    position_title: str,
    phone: str,
    groups: list[EmployeeGroup],
    created_by: OrganizationMembership | None,
    context: TenantContext,
    request=None,
) -> OrganizationInvitation:
    """Пригласить уже существующую учётную запись в организацию.

    Учётная запись глобальная, а членство появляется только с согласия
    человека: он получает письмо и принимает приглашение под своим входом.
    """

    issued = issue_invitation(
        organization=organization,
        email=user.email,
        role=role,
        expires_at=timezone.now() + MEMBERSHIP_INVITATION_TTL,
        created_by=created_by,
        position_title=position_title,
        phone=phone,
        group_ids=[group.id for group in groups],
    )
    record_audit_event(
        action="identity.employee_invited",
        actor=context.actor_user,
        organization=organization,
        object_type="OrganizationInvitation",
        object_id=str(issued.invitation.id),
        payload={"role": role},
        request=request,
    )
    enqueue_event(
        DomainEvent(
            aggregate_type="OrganizationInvitation",
            aggregate_id=str(issued.invitation.id),
            event_type=MEMBERSHIP_INVITATION_REQUESTED,
            payload={"invitationId": issued.invitation.id},
            tenant_context=context,
        )
    )
    return issued.invitation
