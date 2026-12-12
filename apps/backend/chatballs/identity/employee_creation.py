"""Manual employee creation and membership invitations."""

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction

from chatballs.events.services import DomainEvent, enqueue_event
from chatballs.i18n import t
from chatballs.identity.audit import record_audit_event
from chatballs.identity.employee_access import set_groups
from chatballs.identity.employee_invitation_queries import _pending
from chatballs.identity.employee_outcomes import EmployeeOutcome, denied, rejected
from chatballs.identity.employee_password import clean_password_mode, issue_initial_password
from chatballs.identity.employee_support import employee_payload
from chatballs.identity.employee_validation import (
    ASSIGNABLE_ROLES,
    clean_position_title,
    resolve_groups,
)
from chatballs.identity.event_handlers import INITIAL_ACCESS_REQUESTED
from chatballs.identity.governance import EmployeeAction, can_create_role
from chatballs.identity.invitation_service import invite_employee
from chatballs.identity.models import EmployeeRole, HumanUser, Organization, OrganizationMembership
from chatballs.identity.seat_access import seat_denial


@transaction.atomic
def create_employee(context, body, *, request=None):
    actor = context.membership
    email = HumanUser.objects.normalize_email(str(body.get("email", "")))
    full_name = str(body.get("fullName", "")).strip()
    phone = str(body.get("phone", "")).strip()
    provided_password = str(body.get("temporaryPassword", ""))
    # Кадры E5/E6: пароль первичного доступа письмом либо показать один раз.
    password_mode = clean_password_mode(body.get("passwordMode"))
    position_title, position_error = clean_position_title(body.get("positionTitle"))
    requested_role = str(body.get("role", EmployeeRole.EMPLOYEE))

    if requested_role not in ASSIGNABLE_ROLES:
        return rejected(t("admin.invalid_role"))
    if not can_create_role(actor, requested_role):
        return denied(
            context, None, f"{EmployeeAction.CREATE}:{requested_role}", request=request
        )
    if not email:
        return rejected(t("admin.email_required"))
    if not full_name:
        return rejected(t("admin.full_name_required"))
    if position_error:
        return rejected(position_error)
    if provided_password:
        return rejected(t("admin.temporary_passwords_unsupported"))
    cloud = settings.CHATBALLS_DELIVERY_MODE == "CLOUD"
    if password_mode is None or (cloud and password_mode != "mail"):
        return rejected(t("admin.unknown_password_mode"))
    groups, groups_error = resolve_groups(actor.organization, body.get("groupIds"))
    if groups_error:
        return rejected(groups_error)

    # Для платных ролей ту же блокировку берёт seat_denial. Смена роли
    # приглашения на бесплатную тоже должна сериализоваться с принятием.
    if cloud and requested_role == EmployeeRole.ADMIN:
        Organization.objects.select_for_update(no_key=True).get(pk=actor.organization_id)
    refusal = seat_denial(actor.organization_id, requested_role, invitation_email=email)
    if refusal:
        return rejected(t(refusal), "forbidden")
    if cloud and _pending(actor.organization_id).filter(email__iexact=email).exists():
        return rejected(t("admin.email_taken"))
    existing = HumanUser.objects.filter(email__iexact=email).first()
    if existing is not None and (
        not existing.is_active
        or OrganizationMembership.objects.filter(user=existing, organization=actor.organization).exists()
    ):
        return rejected(t("admin.email_taken"))

    # В Cloud резервируем место до принятия даже для нового адреса.
    # Коробка создаёт нового сотрудника сразу и приглашает существующий аккаунт.
    if cloud or existing is not None:
        try:
            validate_email(email)
        except ValidationError:
            return rejected(t("setup.email_invalid"))
        if len(email) > 254:
            return rejected(t("setup.email_invalid"))
        if len(full_name) > 255:
            return rejected(t("setup.your_name_too_long"))
        if len(phone) > 32:
            return rejected(t("webchat.invalid_phone"))
        invite_employee(
            organization=actor.organization,
            email=email,
            invitee_name=full_name,
            role=requested_role,
            position_title=position_title,
            phone=phone,
            groups=groups or [],
            created_by=actor,
            context=context,
            request=request,
        )
        return EmployeeOutcome({"employee": None, "password": None, "invited": True})

    user = HumanUser.objects.create_user(
        email=email,
        password=None,
        full_name=full_name,
        is_staff=False,
        is_superuser=False,
        must_change_password=True,
    )
    profile = OrganizationMembership.objects.create(
        user=user,
        organization=actor.organization,
        role=requested_role,
        position_title=position_title,
        phone=phone,
    )
    if groups:
        set_groups(profile, groups)
    password = issue_initial_password(user) if password_mode == "show" else None
    record_audit_event(
        action="identity.employee_created",
        actor=context.actor_user,
        organization=actor.organization,
        object_type="HumanUser",
        object_id=str(user.id),
        payload={"role": requested_role, "passwordMode": password_mode},
        request=request,
    )
    if password_mode == "mail":
        enqueue_event(
            DomainEvent(
                aggregate_type="HumanUser",
                aggregate_id=str(user.id),
                event_type=INITIAL_ACCESS_REQUESTED,
                payload={"userId": user.id},
                tenant_context=context,
            )
        )
    return EmployeeOutcome(
        {"employee": employee_payload(profile, actor), "password": password},
    )
