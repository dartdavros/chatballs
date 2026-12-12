from django.http import Http404
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.api.permissions import CloudDeliveryOnly
from chatballs.identity.models import Organization
from chatballs.integrations.subscription_selection import apply_connection_selection
from chatballs.platform.authentication import PlatformTokenAuthentication
from chatballs.platform.history_access import record_window_change
from chatballs.platform.permissions import HasPlatformCapability
from chatballs.platform.pilot_operator_seats import applied_operator_seats
from chatballs.platform.terms_contract import TermsCommand
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.ingress import organization_route_by_public_id


class OrganizationTermsView(APIView):
    authentication_classes = [PlatformTokenAuthentication]
    permission_classes = [CloudDeliveryOnly, HasPlatformCapability]
    required_platform_capability = "platform.organizations.apply_terms"

    def _organization_id(self, public_id):
        route = organization_route_by_public_id(str(public_id))
        if route is None:
            raise Http404()
        return route.organization_id

    def get(self, request, public_id):
        organization_id = self._organization_id(public_id)
        with tenant_atomic(organization_id):
            version = OrganizationTerms.objects.filter(pk=organization_id).values_list("version", flat=True).first()
        return Response({"organizationPublicId": str(public_id), "appliedVersion": version or 0})

    def put(self, request, public_id):
        command = TermsCommand(data=request.data)
        command.is_valid(raise_exception=True)
        version = command.validated_data["version"]
        snapshot = command.data["snapshot"]
        organization_id = self._organization_id(public_id)
        with tenant_atomic(organization_id):
            Organization.objects.select_for_update(no_key=True).get(pk=organization_id)
            current = OrganizationTerms.objects.filter(pk=organization_id).first()
            if current is not None and version == current.version and snapshot != current.snapshot:
                return Response({"code": "version_conflict", "appliedVersion": current.version,
                                 "organizationPublicId": str(public_id)}, status=409)
            if current is None or version > current.version:
                apply_connection_selection(organization_id, snapshot)
                suspended, operator_state = applied_operator_seats(organization_id, current, snapshot)
                applied, _ = OrganizationTerms.objects.update_or_create(
                    organization_id=organization_id, defaults={"snapshot": snapshot, "version": version,
                        "suspended_memberships": suspended, "pilot_operator_state": operator_state}
                )
                record_window_change(current, applied)
                current = applied
        return Response({"organizationPublicId": str(public_id), "appliedVersion": current.version})
