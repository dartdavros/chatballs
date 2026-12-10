from __future__ import annotations

from dataclasses import dataclass

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from chatballs.i18n import t
from chatballs.i18n.audience import customer_language
from chatballs.identity.audit import record_audit_event
from chatballs.identity.group_models import EmployeeGroup, EmployeeGroupMember
from chatballs.identity.invitation_issuance import (
    MEMBERSHIP_INVITATION_REQUESTED as MEMBERSHIP_INVITATION_REQUESTED,
)
from chatballs.identity.invitation_issuance import (
    MEMBERSHIP_INVITATION_TTL as MEMBERSHIP_INVITATION_TTL,
)
from chatballs.identity.invitation_issuance import (
    OWNER_INVITATION_REQUESTED as OWNER_INVITATION_REQUESTED,
)
from chatballs.identity.invitation_issuance import (
    IssuedInvitation as IssuedInvitation,
)
from chatballs.identity.invitation_issuance import (
    _token_hash,
)
from chatballs.identity.invitation_issuance import (
    invite_existing_user as invite_existing_user,
)
from chatballs.identity.invitation_issuance import (
    issue_invitation as issue_invitation,
)
from chatballs.identity.invitation_issuance import (
    refresh_invitation_token as refresh_invitation_token,
)
from chatballs.identity.models import (
    EmployeeRole,
    HumanUser,
    Organization,
    OrganizationInvitation,
    OrganizationMembership,
    OrganizationStatus,
)
from chatballs.identity.seat_access import seat_denial
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.ingress import invitation_route


@dataclass(frozen=True, slots=True)
class AcceptedInvitation:
    invitation: OrganizationInvitation
    membership: OrganizationMembership
    organization: Organization


class InvitationError(Exception):
    """Safe-to-expose invitation accept error."""

    def __init__(self, message: str, *, code: str) -> None:
        super().__init__(message)
        self.code = code


def invitation_preview(token: str) -> dict[str, object] | None:
    """Что видит человек по ссылке до входа: куда зовут и есть ли учётная запись."""

    invitation = pending_invitation_for_token(token)
    if invitation is None:
        return None
    return {
        "email": invitation.email,
        "organizationName": invitation.organization.name,
        "accountExists": HumanUser.objects.filter(email__iexact=invitation.email).exists(),
    }


@transaction.atomic
def register_and_accept(*, token: str, full_name: str, password: str) -> AcceptedInvitation:
    """Создать учётную запись по приглашению и сразу принять его.

    Только для адреса без учётной записи: у существующей есть пароль, и
    приглашение принимается после входа. Пароль проверяется теми же
    правилами, что в мастере первого запуска.
    """

    invitation = pending_invitation_for_token(token)
    if invitation is None:
        raise InvitationError(t("identity.invitation_invalid"), code="invitation_invalid")
    if HumanUser.objects.filter(email__iexact=invitation.email).exists():
        raise InvitationError(t("identity.invitation_account_exists"), code="account_exists")
    name = " ".join(full_name.split())
    if not name:
        raise ValidationError({"fullName": t("setup.your_name_required")})
    probe = HumanUser(email=invitation.email, full_name=name)
    validate_password(password, user=probe)
    user = HumanUser.objects.create_user(
        email=invitation.email,
        password=password,
        full_name=name,
        is_staff=False,
        is_superuser=False,
        must_change_password=False,
    )
    return accept_invitation(token=token, user=user)


def pending_invitation_for_token(token: str) -> OrganizationInvitation | None:
    return _invitation_for_token(token, accepted=False)


def _invitation_for_token(token: str, *, accepted: bool) -> OrganizationInvitation | None:
    """Приглашение по токену из письма — без tenant-контекста на входе.

    Ссылка /join приходит до входа в организацию, а таблица приглашений и
    строка организации роли app без контекста не видны (tenancy/0003, 0033).
    Организацию находит security-barrier каталог по хэшу токена (tenancy/0035),
    и приглашение читается уже в её контексте — вместе с организацией, чтобы
    вызывающий код мог обращаться к ней и после выхода из контекста.
    """

    if not token:
        return None
    token_hash = _token_hash(token)
    route = invitation_route(token_hash)
    if route is None:
        return None
    query = OrganizationInvitation.objects.select_related("organization").filter(
        id=route.resource_id,
        organization_id=route.organization_id,
        token_hash=token_hash,
        revoked_at__isnull=True,
    )
    if accepted:
        query = query.filter(accepted_at__isnull=False)
    else:
        query = query.filter(accepted_at__isnull=True, expires_at__gt=timezone.now())
    with tenant_atomic(route.organization_id):
        return query.first()


@transaction.atomic
def accept_invitation(*, token: str, user: HumanUser) -> AcceptedInvitation:
    """Принять приглашение: владельца или сотрудника.

    Членство собирается из полей приглашения; для владельца организация ещё
    и активируется. Идемпотентно: повторное принятие того же токена не создаёт
    второго членства. Нужна учётная запись с тем же e-mail.
    """
    invitation = pending_invitation_for_token(token)
    if invitation is None:
        already = _already_accepted_for(token, user)
        if already is not None:
            return already
        raise InvitationError(
            t("identity.invitation_invalid"), code="invitation_invalid"
        )
    normalized_email = user.email.strip().lower()
    if invitation.email.strip().lower() != normalized_email:
        raise InvitationError(
            t("identity.invitation_email_mismatch"), code="email_mismatch"
        )

    organization = invitation.organization
    with tenant_atomic(organization.id):
        Organization.objects.select_for_update(no_key=True).get(pk=organization.pk)
        invitation = OrganizationInvitation.objects.select_for_update().get(pk=invitation.pk)
        if invitation.token_hash != _token_hash(token) or invitation.revoked_at:
            raise InvitationError(t("identity.invitation_invalid"), code="invitation_invalid")
        if invitation.accepted_at:
            previous = _already_accepted_for(token, user)
            if previous:
                return previous
        if not invitation.is_pending:
            raise InvitationError(t("identity.invitation_invalid"), code="invitation_invalid")
        refusal = seat_denial(organization.pk, invitation.role, invitation_email=invitation.email,
                              invitation_id=invitation.pk)
        if refusal:
            raise InvitationError(t(refusal), code=refusal.split(".")[-1])
        membership = _ensure_membership(organization, user, invitation)
        if invitation.role == EmployeeRole.OWNER:
            _activate_organization(organization, user, membership)
        invitation.accepted_at = timezone.now()
        invitation.save(update_fields=["accepted_at"])
        record_audit_event(
            action=(
                "organization.owner_activated"
                if invitation.role == EmployeeRole.OWNER
                else "identity.invitation_accepted"
            ),
            actor=user,
            organization=organization,
            object_type="OrganizationInvitation",
            object_id=str(invitation.id),
            payload={"role": invitation.role},
        )
    return AcceptedInvitation(
        invitation=invitation, membership=membership, organization=organization
    )


def _ensure_membership(
    organization: Organization, user: HumanUser, invitation: OrganizationInvitation
) -> OrganizationMembership:
    position_title = invitation.position_title
    if not position_title and invitation.role == EmployeeRole.OWNER:
        position_title = t("setup.owner_position", language=customer_language(organization))
    membership, created = OrganizationMembership.objects.get_or_create(
        user=user,
        organization=organization,
        defaults={
            "role": invitation.role,
            "position_title": position_title,
            "phone": invitation.phone,
            "totp_required": False,
        },
    )
    if membership.role != invitation.role:
        # Уже существующее членство с другой ролью приглашение молча не меняет:
        # это конфликт, а не повышение.
        raise InvitationError(
            t("identity.role_conflict"),
            code="role_conflict",
        )
    if created and invitation.group_ids:
        # Группы, которые к моменту принятия ещё существуют.
        groups = EmployeeGroup.objects.filter(
            organization=organization, id__in=list(invitation.group_ids)
        )
        EmployeeGroupMember.objects.bulk_create(
            [
                EmployeeGroupMember(
                    organization_id=organization.id, group=group, employee=membership
                )
                for group in groups
            ]
        )
    return membership


def _activate_organization(
    organization: Organization,
    user: HumanUser,
    membership: OrganizationMembership,
) -> None:
    if organization.status != OrganizationStatus.ACTIVE:
        organization.status = OrganizationStatus.ACTIVE
        organization.save(update_fields=["status"])


def _already_accepted_for(
    token: str, user: HumanUser
) -> AcceptedInvitation | None:
    """Idempotent re-accept: if this token was already accepted by the same user,
    return the existing result instead of raising."""
    invitation = _invitation_for_token(token, accepted=True)
    if invitation is None:
        return None
    with tenant_atomic(invitation.organization_id):
        membership = OrganizationMembership.objects.filter(
            user=user, organization=invitation.organization
        ).first()
    if membership is None:
        return None
    return AcceptedInvitation(
        invitation=invitation, membership=membership, organization=invitation.organization
    )
