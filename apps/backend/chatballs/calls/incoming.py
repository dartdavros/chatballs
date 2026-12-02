from django.db.models import Q
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.calls.errors import CallAccessDenied
from chatballs.calls.models import PENDING_CALL_STATUSES, UNFINISHED_CALL_STATUSES, ParticipantSide
from chatballs.calls.operations import call_queryset
from chatballs.calls.permissions import ensure_call_access
from chatballs.calls.serializers import call_payload


class IncomingCallView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        context = request.tenant_context
        call = None
        if context.actor_user is not None and context.membership is not None:
            now = timezone.now()
            call = call_queryset().filter(
                Q(queue_deadline__isnull=True, invite__expires_at__gt=now)
                | Q(offer_expires_at__gt=now, queue_deadline__gt=now)
                | ~Q(status__in=PENDING_CALL_STATUSES),
                organization_id=context.organization_id, initiated_by=context.actor_user,
                initiator_side=ParticipantSide.CUSTOMER, status__in=UNFINISHED_CALL_STATUSES,
            ).first()
            if call:
                try:
                    ensure_call_access(user=context.membership, call_session=call)
                except CallAccessDenied:
                    call = None
        payload = call_payload(call) if call else None
        if call and call.queue_deadline:
            payload["queued"] = True
        return Response({"call": payload}, headers={"Cache-Control": "no-store"})
