from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.calls.active_queue import list_active_calls
from chatballs.calls.errors import CallAccessDenied, CallConflict
from chatballs.calls.models import CallSession
from chatballs.calls.operator_queue import list_waiting_calls, take_waiting_call
from chatballs.calls.serializers import call_payload, ice_servers_payload
from chatballs.calls.services import issue_staff_access_token
from chatballs.i18n import t


class OperatorQueueView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        context = request.tenant_context
        return Response({"items": list_waiting_calls(context), "activeCalls": list_active_calls(context)},
                        headers={"Cache-Control": "no-store"})


class TakeQueuedCallView(APIView):
    permission_classes = [IsAuthenticated]
    required_entitlement = "p2p_calls"

    def post(self, request, call_session_id):
        try:
            call = take_waiting_call(request.tenant_context, call_session_id)
            access = issue_staff_access_token(context=request.tenant_context, call_session=call)
        except CallSession.DoesNotExist:
            return Response({"detail": t("calls.not_found")}, status=404)
        except CallAccessDenied as error:
            return Response({"detail": str(error)}, status=403)
        except CallConflict as error:
            return Response({"detail": str(error)}, status=409)
        return Response({"call": call_payload(call), "accessToken": access, "iceServers": ice_servers_payload()},
                        headers={"Cache-Control": "no-store"})
