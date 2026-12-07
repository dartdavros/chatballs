from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.api.permissions import CloudDeliveryOnly
from chatballs.identity.models import EmployeeRole


class OrganizationManagementSession(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [CloudDeliveryOnly, IsAuthenticated]

    def get(self, request):
        member = request.tenant_context.membership
        if (member.role not in (EmployeeRole.OWNER, EmployeeRole.ADMIN)
                or member.dismissed_at is not None or not request.user.is_active):
            raise PermissionDenied()
        return Response({"organization_id": request.tenant_context.organization.public_id,
                         "account_id": request.user.pk, "role": member.role,
                         "account_name": member.user.full_name or member.user.email},
                        headers={"Cache-Control": "private, no-store"})
