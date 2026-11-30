from django.core.exceptions import ValidationError
from rest_framework.response import Response

from chatballs.i18n import t
from chatballs.support_portals.api import validation_response
from chatballs.support_portals.article_order import move_article
from chatballs.support_portals.portal_views import PortalBaseView


class ArticleOrderView(PortalBaseView):
    def post(self, request, portal_id, article_id):
        portal = self.portal(request, portal_id)
        if portal is None:
            return Response({"detail": t("portals.not_found")}, status=404)
        try:
            move_article(portal, article_id, request.data)
        except ValidationError as error:
            return validation_response(error)
        return Response(status=204)
