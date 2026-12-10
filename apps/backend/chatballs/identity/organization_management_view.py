from django.db.models import Q
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.api.permissions import CloudDeliveryOnly
from chatballs.identity.models import EmployeeRole
from chatballs.integrations.subscription_selection import workspace_connections
from chatballs.platform.pilot_operator_seats import pilot_operator_roster
from chatballs.support_portals.models import SupportPortal
from chatballs.support_portals.statuses import PortalStatus


class OrganizationManagementSession(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [CloudDeliveryOnly, IsAuthenticated]

    def get(self, request, portals=False, connections=False, operators=False):
        member = request.tenant_context.membership
        if (member.role not in (EmployeeRole.OWNER, EmployeeRole.ADMIN)
                or member.dismissed_at is not None or not request.user.is_active):
            raise PermissionDenied()
        if portals:
            items = list(SupportPortal.objects.filter(
                organization=request.tenant_context.organization, status=PortalStatus.PUBLISHED,
            ).order_by("name", "pk").values("id", "name"))
            return Response({"items": items}, headers={"Cache-Control": "private, no-store"})
        if connections:
            items = list(workspace_connections(request.tenant_context.organization_id).filter(
                Q(is_active=True) | Q(suspended_by_subscription=True),
            ).order_by("provider", "name", "pk").values("id", "name", "provider", "suspended_by_subscription"))
            return Response({"items": items}, headers={"Cache-Control": "private, no-store"})
        if operators:
            return Response({"selection": pilot_operator_roster(request.tenant_context.organization_id)},
                            headers={"Cache-Control": "private, no-store"})
        return Response({"organization_id": request.tenant_context.organization.public_id,
                         "account_id": request.user.pk, "role": member.role,
                         "account_name": member.user.full_name or member.user.email},
                        headers={"Cache-Control": "private, no-store"})
