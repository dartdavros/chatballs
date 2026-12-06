from django.http import Http404
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.api.permissions import CloudDeliveryOnly
from chatballs.platform.authentication import PlatformTokenAuthentication
from chatballs.platform.permissions import HasPlatformCapability
from chatballs.platform.usage_model import InboundUsage
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.ingress import organization_route_by_public_id


class UsagePage(serializers.Serializer):
    after = serializers.IntegerField(min_value=0, max_value=2**63-1, default=0)


class UsageView(APIView):
    authentication_classes = [PlatformTokenAuthentication]
    permission_classes = [CloudDeliveryOnly, HasPlatformCapability]
    required_platform_capability = "platform.organizations.read_usage"

    def get(self, request, public_id):
        query = UsagePage(data=request.query_params)
        query.is_valid(raise_exception=True)
        route = organization_route_by_public_id(str(public_id))
        if route is None:
            raise Http404()
        after = query.validated_data["after"]
        with tenant_atomic(route.organization_id):
            rows = list(InboundUsage.objects.filter(organization_id=route.organization_id, pk__gt=after)
                        .order_by("pk").values("id", "event_id", "received_at", "terms_version")[:201])
        return Response({"organizationPublicId": str(public_id), "events": rows[:200],
                         "next": rows[min(len(rows), 200)-1]["id"] if rows else after, "hasMore": len(rows) > 200})
