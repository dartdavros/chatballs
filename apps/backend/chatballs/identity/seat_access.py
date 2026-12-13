"""Reserve paid roles within the transaction that creates the membership or invitation."""

from django.conf import settings

from chatballs.identity.models import EmployeeRole
from chatballs.platform.membership_selection import (
    SEATED_ROLES,
    eligible_memberships,
    operator_invitations,
    operator_memberships,
    suspended_invitations,
)
from chatballs.platform.terms_access import applied_snapshot, locked_snapshot


def _occupant_status(row):
    """Состояние сотрудника, занимающего место: блокировка, ожидание входа или работа."""
    if row["blocked_at"] is not None:
        return "blocked"
    return "invited" if row["user__must_change_password"] else "active"


def seat_denial(organization_id, role, *, previous_role=None, invitation_email=None, invitation_id=None):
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
    paused = suspended_invitations(organization_id)
    if invitation_id in paused:
        return "identity.cloud_seats_exhausted"
    memberships = operator_memberships(organization_id).filter(eligible_memberships(organization_id))
    invitations = operator_invitations(organization_id).exclude(pk__in=paused)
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
    memberships = operator_memberships(organization_id).filter(eligible_memberships(organization_id))
    reserved = operator_invitations(organization_id).exclude(pk__in=suspended_invitations(organization_id)).count()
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
