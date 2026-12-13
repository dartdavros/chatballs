"""Effective team-report actions, independent of ordinary conversation access."""

from chatballs.identity.models import EmployeeRole
from chatballs.platform.terms_access import feature_enabled


def report_actions(actor, supervised_groups=None):
    if not feature_enabled(actor.organization_id, "reports"):
        return []
    return role_report_actions(actor, supervised_groups)


def role_report_actions(actor, supervised_groups=None):
    if actor.role in {EmployeeRole.OWNER, EmployeeRole.ADMIN}:
        return ["reports.view", "reports.export"]
    if actor.role == EmployeeRole.SUPERVISOR:
        controlled = supervised_groups if supervised_groups is not None else (
            feature_enabled(actor.organization_id, "supervisors") and actor.supervision_links.exists()
        )
        if controlled:
            return ["reports.view", "reports.export"]
    return []
