from django.http import Http404
from rest_framework.parsers import FormParser, MultiPartParser

from chatballs.support_portals.logos import change_logo, logo_response
from chatballs.support_portals.portal_views import PortalBaseView
from chatballs.support_portals.public_views import PublicPortalView
from chatballs.support_portals.selectors import portal_for_context
from chatballs.support_portals.serializers import portal_payload
from chatballs.tenancy.database import tenant_atomic


def update_logo(context, portal_id, **kwargs):
    return {"portal": portal_payload(change_logo(context, portal_for_context(context, portal_id), **kwargs))}


class PortalLogoView(PortalBaseView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, portal_id):
        portal = self.portal(request, portal_id)
        if portal is None:
            raise Http404
        return logo_response(portal)

    def post(self, request, portal_id):
        return self.result(request, update_logo, portal_id, upload=request.FILES.get("file"))

    def delete(self, request, portal_id):
        return self.result(request, update_logo, portal_id, remove=True)


class PublicPortalLogoView(PublicPortalView):
    def get(self, request):
        resolved = self.resolve(request)
        if resolved is None:
            raise Http404
        context, portal = resolved
        with tenant_atomic(context):
            return logo_response(portal)
