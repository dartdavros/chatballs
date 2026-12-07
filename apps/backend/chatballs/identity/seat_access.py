"""Reserve paid roles within the transaction that creates the membership or invitation."""

from django.conf import settings
from django.utils import timezone

from chatballs.identity.models import EmployeeRole, OrganizationInvitation, OrganizationMembership
from chatballs.platform.selection_access import selected_ids
from chatballs.platform.terms_access import applied_snapshot, locked_snapshot

SEATED_ROLES = (EmployeeRole.EMPLOYEE, EmployeeRole.SUPERVISOR)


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
    return {
        "paid": paid,
        "occupied": occupied,
        "reserved": reserved,
        "free": max(0, paid - occupied - reserved),
    }
