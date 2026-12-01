from django.db import transaction

from chatballs.calls.lifecycle import transition_call
from chatballs.calls.models import PENDING_CALL_STATUSES, CallKind, CallSession, CallStatus
from chatballs.notifications.realtime import notify_notifications_changed


def cancel_disabled_invites(integration):
    disabled = [
        kind for kind, enabled in (
            (CallKind.AUDIO, integration.audio_calls_enabled),
            (CallKind.VIDEO, integration.video_calls_enabled),
        ) if not enabled
    ]
    if not disabled:
        return
    pending = list(CallSession.objects.select_for_update().filter(
        organization_id=integration.organization_id, delivery_connection=integration,
        status__in=PENDING_CALL_STATUSES, kind__in=disabled,
    ).order_by("pk"))
    for call in pending:
        transition_call(call_session_id=call.pk, target_status=CallStatus.CANCELLED)
    if pending:
        user_ids = {call.initiated_by_id for call in pending if call.initiated_by_id is not None}
        transaction.on_commit(lambda: notify_notifications_changed(user_ids))
