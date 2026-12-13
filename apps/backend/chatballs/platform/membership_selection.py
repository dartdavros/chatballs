"""Apply operator-seat choices only to memberships that existed at the transition."""
from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from chatballs.identity.invitation_models import OrganizationInvitation
from chatballs.identity.models import EmployeeRole, OrganizationMembership

from .terms_model import OrganizationTerms

SEATED_ROLES = (EmployeeRole.EMPLOYEE, EmployeeRole.SUPERVISOR)


def suspended_at_transition(organization_id, current, snapshot):
    selected = snapshot["selected"]["memberships"]
    if selected is None:
        return current.suspended_memberships if current and current.pilot_operator_state else None
    previous_limit = current.snapshot["limits"]["seats"] if current else None
    limit = snapshot["limits"]["seats"]
    reduced = limit is not None and (previous_limit is None or limit < previous_limit)
    if (current and current.suspended_memberships is not None
            and selected == current.snapshot["selected"]["memberships"]
            and not reduced):
        return current.suspended_memberships
    return list(OrganizationMembership.objects.filter(organization_id=organization_id, role__in=SEATED_ROLES,
                dismissed_at__isnull=True).exclude(pk__in=selected).order_by("pk").values_list("pk", flat=True))


def _membership_state(organization_id):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return None
    return OrganizationTerms.objects.filter(pk=organization_id).values_list(
        "suspended_memberships", "snapshot__selected__memberships").first()


def eligible_memberships(organization_id):
    row = _membership_state(organization_id)
    if not row:
        return Q()
    # Previously applied snapshots predate the materialized list. Respect their
    # explicit selection until a delivery records the actual suspended accounts.
    if row[0] is not None:
        return ~Q(pk__in=row[0])
    return Q(pk__in=row[1]) if row[1] is not None else Q()


def can_use_workspace(member):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" or member.role not in SEATED_ROLES:
        return True
    row = _membership_state(member.organization_id)
    if not row:
        return True
    return member.pk not in row[0] if row[0] is not None else row[1] is None or member.pk in row[1]


def operator_memberships(organization_id):
    return OrganizationMembership.objects.filter(
        organization_id=organization_id, dismissed_at__isnull=True, role__in=SEATED_ROLES,
    )


def operator_invitations(organization_id):
    return OrganizationInvitation.objects.filter(
        organization_id=organization_id, accepted_at__isnull=True, revoked_at__isnull=True,
        expires_at__gt=timezone.now(), role__in=SEATED_ROLES,
    )


def suspended_invitations(organization_id):
    state = OrganizationTerms.objects.filter(pk=organization_id).values_list("pilot_operator_state", flat=True).first()
    return state["suspended_invitations"] if state else []
