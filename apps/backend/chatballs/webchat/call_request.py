from rest_framework.request import Request
from rest_framework.response import Response

from chatballs.calls.customer_requests import request_customer_call
from chatballs.calls.errors import CallAccessDenied, CallConflict, CallTokenError
from chatballs.calls.models import CallKind
from chatballs.calls.serializers import ice_servers_payload, public_invite_payload
from chatballs.i18n import t
from chatballs.webchat.access import _PublicSession, _resolved_web_session, session_available
from chatballs.webchat.consent import require_current_consent


class WebchatCallRequestView(_PublicSession):
    def post(self, request: Request) -> Response:
        kind = request.data.get("kind")
        if kind not in CallKind.values:
            return Response({"detail": t("calls.kind_invalid")}, status=400)
        with _resolved_web_session(request) as (context, session):
            if session is None:
                return Response({"detail": t("webchat.session_not_found")}, status=401)
            if not session_available(session, request):
                return Response({"detail": t("webchat.widget_unavailable")}, status=403)
            try:
                require_current_consent(session)
                resolved = request_customer_call(context=context, session=session, kind=kind)
            except CallAccessDenied as error:
                return Response({"detail": str(error)}, status=403)
            except (CallConflict, CallTokenError) as error:
                return Response({"detail": str(error)}, status=409)
            response = Response({
                "call": public_invite_payload(resolved.invite.call_session, resolved.invite.expires_at),
                "accessToken": resolved.customer_access_token,
                "iceServers": ice_servers_payload(),
            })
            response["Cache-Control"] = "no-store"
            return response
