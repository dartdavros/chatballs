"""Installation-wide permissions derived from delivery mode and current memberships."""

from __future__ import annotations

from collections.abc import Collection

from django.conf import settings
from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView

from chatballs.identity.models import EmployeeRole, HumanUser, OrganizationMembership
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.ingress import membership_routes_for_user


def is_instance_admin(user: object) -> bool:
    return (
        settings.CHATBALLS_DELIVERY_MODE == "SELF_HOSTED"
        and isinstance(user, HumanUser)
        and user.is_active
        and bool(getattr(user, "is_instance_admin", False))
    )


def can_view_instance_settings(user: object) -> bool:
    return can_manage_platform(user)


def can_manage_platform(user: object, *, active_roles: Collection[str] | None = None) -> bool:
    return is_instance_admin(user) or _has_self_hosted_role(
        user, (EmployeeRole.OWNER, EmployeeRole.ADMIN), active_roles
    )


def can_create_organization(user: object, *, active_roles: Collection[str] | None = None) -> bool:
    return _has_self_hosted_role(user, (EmployeeRole.OWNER,), active_roles)


def _has_self_hosted_role(
    user: object, required: tuple[str, ...], active_roles: Collection[str] | None
) -> bool:
    if settings.CHATBALLS_DELIVERY_MODE != "SELF_HOSTED":
        return False
    if not isinstance(user, HumanUser) or not user.is_active:
        return False
    if active_roles is not None:
        return any(role in active_roles for role in required)
    for route in membership_routes_for_user(user.id):
        with tenant_atomic(route.organization_id):
            if OrganizationMembership.objects.filter(
                pk=route.resource_id, user=user, blocked_at__isnull=True, role__in=required
            ).exists():
                return True
    return False


class InstanceSettingsPermission(BasePermission):
    """Platform reads and writes use the same current management authority."""

    message = "Instance administrator rights are required"

    def has_permission(self, request: Request, view: APIView) -> bool:
        if request.method in SAFE_METHODS:
            return can_view_instance_settings(request.user)
        return can_manage_platform(request.user)


class CanManagePlatform(BasePermission):
    def has_permission(self, request: Request, view: APIView) -> bool:
        return can_manage_platform(request.user)


class IsInstanceAdmin(BasePermission):
    message = "Instance administrator rights are required"

    def has_permission(self, request: Request, view: APIView) -> bool:
        return is_instance_admin(request.user)
