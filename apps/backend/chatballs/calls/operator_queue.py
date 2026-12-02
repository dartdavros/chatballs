from django.db import IntegrityError, transaction
from django.utils import timezone

from chatballs.calls.errors import CallAccessDenied, CallConflict
from chatballs.calls.models import (
    PENDING_CALL_STATUSES,
    UNFINISHED_CALL_STATUSES,
    CallOffer,
    CallParticipant,
    CallSession,
    CallStatus,
    ParticipantSide,
)
from chatballs.calls.permissions import ensure_call_access
from chatballs.calls.public_access import answer_customer_call
from chatballs.calls.queue_policy import call_queue_policy
from chatballs.calls.queue_routing import release_locked_offer
from chatballs.conversations.models import LifecycleState
from chatballs.i18n import t
from chatballs.identity.operation_modes import lock_organization
from chatballs.identity.work_status_codes import WorkStatus
from chatballs.notifications.realtime import notify_notifications_changed


def _queue(context):
    return CallSession.objects.filter(
        organization_id=context.organization_id, initiator_side=ParticipantSide.CUSTOMER,
        queue_deadline__isnull=False,
    ).select_related("conversation__contact", "conversation__channel", "delivery_connection__channel")


def _occupied(context):
    return CallSession.objects.filter(initiated_by=context.actor_user, status__in=UNFINISHED_CALL_STATUSES)


def _is_offer(call):
    return call.queue_deadline and call.initiator_side == ParticipantSide.CUSTOMER and call.status in PENDING_CALL_STATUSES


def _check_access(context, call, groups, policies):
    ensure_call_access(user=context.membership, call_session=call)
    if call.conversation.assigned_operator_id == context.actor_user.id:
        return
    connection = call.delivery_connection
    if connection.pk not in policies:
        policies[connection.pk] = call_queue_policy(connection).routing_groups(connection.channel.group_id)
    allowed = policies[connection.pk]
    if allowed and groups.isdisjoint(allowed):
        raise CallAccessDenied(t("calls.conversation_outside_groups"))


def _groups(context):
    return set(context.membership.group_links.values_list("group_id", flat=True))


def list_waiting_calls(context):
    if not context.membership or context.membership.work_status != WorkStatus.READY:
        return []
    calls = list(_queue(context).filter(status__in=PENDING_CALL_STATUSES, queue_deadline__gt=timezone.now(),
                                       conversation__lifecycle=LifecycleState.OPEN).order_by("requested_at", "pk"))
    if not calls:
        return []
    occupied = _occupied(context).first()
    if occupied and (occupied.organization_id != context.organization_id or not _is_offer(occupied)):
        return []
    groups, policies = _groups(context), {}
    items = []
    for call in calls:
        try:
            _check_access(context, call, groups, policies)
        except CallAccessDenied:
            continue
        contact = call.conversation.contact
        items.append({
            "id": str(call.pk), "kind": call.kind, "conversationId": call.conversation_id,
            "contactName": contact.name if contact else "", "requestedAt": call.requested_at.isoformat(),
        })
    return items


@transaction.atomic
def take_waiting_call(context, call_id):
    lock_organization(context.organization_id)
    call = _queue(context).select_for_update(of=("self",)).get(pk=call_id)
    if not context.membership:
        raise CallAccessDenied(t("calls.operator_context_required"))
    _check_access(context, call, _groups(context), {})
    user_id = context.actor_user.id
    if call.initiated_by_id == user_id and call.status in (CallStatus.ACCEPTED, CallStatus.CONNECTING, CallStatus.ACTIVE):
        return call
    context.membership.refresh_from_db(fields=["work_status"])
    if (context.membership.work_status != WorkStatus.READY or not _is_offer(call)
            or call.queue_deadline <= timezone.now() or call.conversation.lifecycle != LifecycleState.OPEN):
        raise CallConflict(t("calls.invite_cannot_accept"))
    other = _occupied(context).exclude(pk=call.pk).select_for_update().first()
    if other:
        if other.organization_id != context.organization_id or not _is_offer(other):
            raise CallConflict(t("calls.unfinished_call_exists"))
        release_locked_offer(other)
    previous = call.initiated_by_id
    if previous != user_id:
        call.participants.filter(side=ParticipantSide.STAFF).delete()
        CallParticipant.objects.create(call_session=call, side=ParticipantSide.STAFF, user=context.actor_user)
        CallOffer.objects.get_or_create(call_session=call, user=context.actor_user,
                                        defaults={"offered_at": timezone.now()})
    call.initiated_by_id = user_id
    call.status = CallStatus.RINGING
    call.offer_expires_at = call.queue_deadline
    try:
        call.save(update_fields=["initiated_by", "offer_expires_at", "status", "updated_at"])
    except IntegrityError as error:
        if getattr(getattr(error.__cause__, "diag", None), "constraint_name", None) != "uniq_unfinished_call_initiator":
            raise
        raise CallConflict(t("calls.unfinished_call_exists")) from error
    answered = answer_customer_call(call=call, context=context, accept=True)
    recipients = {user_id, previous} - {None}
    transaction.on_commit(lambda: notify_notifications_changed(recipients))
    return answered
