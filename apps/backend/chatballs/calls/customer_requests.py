from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from chatballs.calls.errors import CallAccessDenied, CallConflict
from chatballs.calls.models import (
    UNFINISHED_CALL_STATUSES,
    CallInvite,
    CallParticipant,
    CallSession,
    CallStatus,
    InviteDeliveryStatus,
    ParticipantSide,
)
from chatballs.calls.queue_events import queue_changed_on_commit
from chatballs.calls.queue_policy import call_queue_policy
from chatballs.calls.queue_routing import dispatch_waiting_calls
from chatballs.calls.tokens import issue_invite_token
from chatballs.calls.widget_services import open_call_for_identity
from chatballs.conversations.models import (
    ControlMode,
    Conversation,
    ExpectedResponder,
    LifecycleState,
)
from chatballs.i18n import t
from chatballs.identity.operation_modes import lock_organization
from chatballs.integrations.features import call_allowed
from chatballs.platform.usage import record_first_incoming


@transaction.atomic
def request_customer_call(*, context, session, kind):
    lock_organization(session.organization_id)
    session.connection.refresh_from_db(fields=["audio_calls_enabled", "video_calls_enabled", "config"])
    if not call_allowed(session.connection, kind):
        raise CallAccessDenied(t("calls.video_off_entry_point" if kind == "VIDEO" else "calls.calls_off_entry_point"))
    channel = session.connection.channel
    current = Conversation.objects.select_for_update().filter(
        channel=channel, contact=session.identity.contact, lifecycle=LifecycleState.OPEN,
    ).order_by("-last_activity_at").first()
    if current is not None and current.connection_id != session.connection_id:
        raise CallConflict(t("calls.no_client_identity"))
    if current is None:
        current = Conversation.objects.create(
            organization_id=session.organization_id,
            channel=channel,
            group=channel.group,
            connection=session.connection,
            contact=session.identity.contact,
            control_mode=ControlMode.PAUSED,
            expected_responder=ExpectedResponder.OPERATOR,
            waiting_since=timezone.now(),
            transport_meta={"webChatWidgetId": session.widget_id},
        )
    active = CallSession.objects.filter(conversation=current, status__in=UNFINISHED_CALL_STATUSES).first()
    if active and active.queue_deadline and active.status in (CallStatus.REQUESTED, CallStatus.RINGING):
        dispatch_waiting_calls(context)
        active.refresh_from_db()
        if active.status not in UNFINISHED_CALL_STATUSES:
            active = None
    if active is not None:
        if active.kind == kind and active.initiator_side == ParticipantSide.CUSTOMER:
            return open_call_for_identity(identity=session.identity)
        raise CallConflict(t("calls.unfinished_call_exists"))
    record_first_incoming(current)
    deadline = timezone.now() + timedelta(seconds=call_queue_policy(session.connection).wait_seconds)
    call = CallSession.objects.create(
        organization_id=session.organization_id,
        conversation=current,
        initiator_side=ParticipantSide.CUSTOMER,
        delivery_connection=session.connection,
        kind=kind,
        status=CallStatus.REQUESTED,
        queue_deadline=deadline,
    )
    _, token_hash = issue_invite_token()
    CallInvite.objects.create(
        organization_id=session.organization_id,
        call_session=call,
        connection_identity=session.identity,
        token_hash=token_hash,
        expires_at=deadline,
        delivery_status=InviteDeliveryStatus.SENT,
    )
    CallParticipant.objects.create(
        organization_id=session.organization_id, call_session=call, side=ParticipantSide.CUSTOMER,
        connection_identity=session.identity,
    )
    dispatch_waiting_calls(context)
    queue_changed_on_commit(context.organization_id)
    return open_call_for_identity(identity=session.identity)
