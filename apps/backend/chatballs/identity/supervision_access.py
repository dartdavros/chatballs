"""Effective supervision grants. Stored group links survive plan changes."""

from django.db.models import Q

from chatballs.identity.models import EmployeeRole
from chatballs.platform.terms_access import feature_enabled


def can_supervise(member):
    return member.role == EmployeeRole.SUPERVISOR and feature_enabled(member.organization_id, "supervisors")


def supervisors_of(organization_id, group_id):
    if not group_id or not feature_enabled(organization_id, "supervisors"):
        return Q(pk__in=[])
    return Q(role=EmployeeRole.SUPERVISOR, supervision_links__group_id=group_id)
