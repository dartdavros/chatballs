"""Reserve paid roles within the transaction that creates the membership or invitation."""

from django.conf import settings
from django.utils import timezone

from chatballs.identity.models import EmployeeRole, OrganizationInvitation, OrganizationMembership
from chatballs.platform.selection_access import selected_ids
from chatballs.platform.terms_access import applied_snapshot, locked_snapshot

SEATED_ROLES = (EmployeeRole.EMPLOYEE, EmployeeRole.SUPERVISOR)


def _occupant_status(row):
    """Состояние сотрудника, занимающего место: блокировка, ожидание входа или работа."""
    if row["blocked_at"] is not None:
        return "blocked"
    return "invited" if row["user__must_change_password"] else "active"


def seat_denial(organization_id, role, *, previous_role=None, invitation_email=None):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" or role not in SEATED_ROLES:
        return None
    # Serializes the last seat with concurrent admissions and terms delivery.
    snapshot = locked_snapshot(organization_id)
    if snapshot is None:
        return "identity.cloud_terms_pending"
    if role == EmployeeRole.SUPERVISOR and not snapshot["features"]["supervisors"]:
        return "identity.cloud_supervisor_unavailable"
    if previous_role in SEATED_ROLES:
        return None
    memberships = OrganizationMembership.objects.filter(
        organization_id=organization_id, dismissed_at__isnull=True, role__in=SEATED_ROLES
    )
    # Сохраняемые места: членство вне выбора понижения место не занимает.
    selected = selected_ids(organization_id, "memberships")
    if selected is not None:
        memberships = memberships.filter(pk__in=selected)
    invitations = OrganizationInvitation.objects.filter(
        organization_id=organization_id, accepted_at__isnull=True, revoked_at__isnull=True,
        expires_at__gt=timezone.now(), role__in=SEATED_ROLES,
    )
    if invitation_email:
        invitations = invitations.exclude(email__iexact=invitation_email)
    if memberships.count() + invitations.count() >= snapshot["limits"]["seats"]:
        return "identity.cloud_seats_exhausted"
    return None


def seat_usage(organization_id):
    """Занятость операторских мест для показа: оплачено, занято, зарезервировано, свободно.

    Читает те же данные, что и выдача места (`seat_denial`), и повторяет её
    арифметику, но без блокировки: вызывать только для чтения.
    """
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return None
    snapshot = applied_snapshot(organization_id)
    if snapshot is None:
        return None
    paid = snapshot["limits"]["seats"]
    if paid is None:
        return None
    memberships = OrganizationMembership.objects.filter(
        organization_id=organization_id, dismissed_at__isnull=True, role__in=SEATED_ROLES
    )
    selected = selected_ids(organization_id, "memberships")
    if selected is not None:
        memberships = memberships.filter(pk__in=selected)
    reserved = OrganizationInvitation.objects.filter(
        organization_id=organization_id, accepted_at__isnull=True, revoked_at__isnull=True,
        expires_at__gt=timezone.now(), role__in=SEATED_ROLES,
    ).count()
    occupied = memberships.count()
    # Кто именно занимает место: по этому списку владелец выбирает сохраняемые
    # места при понижении (кадр 22, «Кому сохранить места»).
    occupants = [
        {"membership_id": row["pk"], "name": row["user__full_name"] or row["user__email"],
         "role": row["role"], "status": _occupant_status(row)}
        for row in memberships.order_by("user__full_name", "pk").values(
            "pk", "role", "blocked_at", "user__full_name", "user__email", "user__must_change_password")
    ]
    return {
        "paid": paid,
        "occupied": occupied,
        "reserved": reserved,
        "free": max(0, paid - occupied - reserved),
        "occupants": occupants,
    }
