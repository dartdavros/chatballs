"""Target-aware governance для управления сотрудниками (SPEC-CHATBALLS-0031 §3).

OWNER и ADMIN идентичны по правам: оба управляют любыми сотрудниками, включая
других администраторов. Отличия ровно два:

- карточка владельца доступна только для просмотра;
- передача владения доступна только самому владельцу.
"""

from __future__ import annotations

from django.conf import settings

from chatballs.identity.models import EmployeeRole, OrganizationMembership
from chatballs.identity.policy import can_administer_access


class EmployeeAction:
    VIEW = "view"
    CREATE = "create"
    UPDATE_PROFILE = "update_profile"
    CHANGE_ROLE = "change_role"
    CHANGE_GROUPS = "change_groups"
    CHANGE_SUPERVISED_GROUPS = "change_supervised_groups"
    BLOCK = "block"
    UNBLOCK = "unblock"
    RESET_PASSWORD = "reset_password"
    TERMINATE_SESSIONS = "terminate_sessions"
    DELETE = "delete"
    DISMISS = "dismiss"
    TRANSFER_OWNERSHIP = "transfer_ownership"


# Действия, запрещённые над владельцем для всех (SPEC-CHATBALLS-0031 §3);
# смена его роли возможна только через ownership flow.
_MANAGED_ACTIONS = frozenset(
    {
        EmployeeAction.VIEW,
        EmployeeAction.UPDATE_PROFILE,
        EmployeeAction.CHANGE_ROLE,
        EmployeeAction.CHANGE_GROUPS,
        EmployeeAction.CHANGE_SUPERVISED_GROUPS,
        EmployeeAction.BLOCK,
        EmployeeAction.UNBLOCK,
        EmployeeAction.RESET_PASSWORD,
        EmployeeAction.TERMINATE_SESSIONS,
        EmployeeAction.DELETE,
        EmployeeAction.DISMISS,
    }
)


def _is_active_manager(actor: OrganizationMembership | None) -> bool:
    return can_administer_access(actor)


def can_create_role(actor: OrganizationMembership | None, new_role: str) -> bool:
    """OWNER и ADMIN назначают фиксированные роли; второй OWNER не создаётся."""
    if not _is_active_manager(actor):
        return False
    return new_role in {EmployeeRole.ADMIN, EmployeeRole.SUPERVISOR, EmployeeRole.EMPLOYEE}


def can_manage_employee(
    actor: OrganizationMembership | None,
    target: OrganizationMembership | None,
    action: str,
) -> bool:
    """Может ли actor выполнить action над target (SPEC-CHATBALLS-0031 §3)."""
    if not _is_active_manager(actor):
        return False
    return _manager_can_act(actor, target, action)


def _manager_can_act(actor, target, action):
    if action == EmployeeAction.TRANSFER_OWNERSHIP:
        # Передаёт владение только действующий OWNER; target — не владелец.
        return (
            actor.role == EmployeeRole.OWNER
            and target is not None
            and target.organization_id == actor.organization_id
            and target.role != EmployeeRole.OWNER
        )

    if target is None or target.organization_id != actor.organization_id:
        return False
    if action not in _MANAGED_ACTIONS:
        return False
    if settings.CHATBALLS_DELIVERY_MODE == "CLOUD" and action in (
        EmployeeAction.RESET_PASSWORD, EmployeeAction.TERMINATE_SESSIONS,
    ):
        return False
    if target.role == EmployeeRole.OWNER:
        return action == EmployeeAction.VIEW
    if target.dismissed_at is not None:
        return action in {EmployeeAction.VIEW, EmployeeAction.DISMISS}
    return True


def employee_management_flags(
    actor: OrganizationMembership | None,
    target: OrganizationMembership,
    *,
    active_manager: bool | None = None,
) -> dict[str, bool]:
    """Флаги доступных действий над target — backend как источник истины
    для скрытия недоступных действий во фронтенде."""
    if active_manager is None:
        active_manager = _is_active_manager(actor)

    def allowed(action):
        return active_manager and _manager_can_act(actor, target, action)

    return {
        "canView": allowed(EmployeeAction.VIEW),
        "canDismiss": target.dismissed_at is None and allowed(EmployeeAction.DISMISS),
        "canUpdateProfile": allowed(EmployeeAction.UPDATE_PROFILE),
        "canChangeRole": allowed(EmployeeAction.CHANGE_ROLE),
        "canChangeGroups": allowed(EmployeeAction.CHANGE_GROUPS),
        "canChangeSupervisedGroups": allowed(EmployeeAction.CHANGE_SUPERVISED_GROUPS),
        "canBlock": allowed(EmployeeAction.BLOCK),
        "canUnblock": allowed(EmployeeAction.UNBLOCK),
        "canResetPassword": allowed(EmployeeAction.RESET_PASSWORD),
        "canTerminateSessions": allowed(EmployeeAction.TERMINATE_SESSIONS),
        "canTransferOwnership": (
            active_manager and actor.role == EmployeeRole.OWNER
            and actor.pk == target.pk and target.role == EmployeeRole.OWNER
        ),
    }
