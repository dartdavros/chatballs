from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Max
from django.utils import timezone

from chatballs.calls.errors import CallAccessDenied
from chatballs.calls.lifecycle import transition_call
from chatballs.calls.models import (
    PENDING_CALL_STATUSES,
    UNFINISHED_CALL_STATUSES,
    CallEndedBy,
    CallOffer,
    CallParticipant,
    CallSession,
    CallStatus,
    ParticipantSide,
)
from chatballs.calls.permissions import ensure_conversation_call_access
from chatballs.calls.queue_policy import call_queue_policy
from chatballs.conversations.models import LifecycleState
from chatballs.i18n import t
from chatballs.identity.models import OrganizationMembership
from chatballs.identity.operation_modes import lock_organization
from chatballs.identity.work_status_codes import WorkStatus
from chatballs.notifications.models import NotificationAudience, NotificationType
from chatballs.notifications.realtime import notify_notifications_changed
from chatballs.notifications.services import notify
from chatballs.presence import online_user_ids


def _waiting_calls(organization_id):
    return CallSession.objects.filter(
        organization_id=organization_id, queue_deadline__isnull=False, status__in=PENDING_CALL_STATUSES,
    )


def _available_staff(organization_id):
    busy = CallSession.objects.filter(
        status__in=UNFINISHED_CALL_STATUSES, initiated_by__isnull=False,
    ).values("initiated_by_id")
    members = list(OrganizationMembership.objects.filter(
        organization_id=organization_id, blocked_at__isnull=True, user__is_active=True, work_status=WorkStatus.READY,
    ).exclude(user_id__in=busy).select_related("user").prefetch_related("group_links").order_by("id"))
    online = online_user_ids(organization_id, [member.user_id for member in members])
    members = [member for member in members if member.user_id in online]
    last_offers = dict(CallOffer.objects.filter(
        organization_id=organization_id, user_id__in=[member.user_id for member in members],
    ).values("user_id").annotate(last_offer=Max("offered_at")).values_list("user_id", "last_offer"))
    return sorted(members, key=lambda member: (
        member.user_id in last_offers, last_offers.get(member.user_id), member.pk,
    ))


def _candidates(call, available, group_ids):
    tried = set(call.offers.values_list("user_id", flat=True))
    eligible = [member for member in available if member.user_id not in tried]
    assigned = call.conversation.assigned_operator_id
    for member in eligible:
        if member.user_id == assigned:
            yield member
            break
    remaining = [member for member in eligible if member.user_id != assigned]
    if not group_ids:
        yield from remaining
        return
    for group_id in group_ids:
        group, remaining = _split_group(remaining, group_id)
        yield from group


def _split_group(members, group_id):
    group = []
    rest = []
    for member in members:
        has_group = any(link.group_id == group_id for link in member.group_links.all())
        (group if has_group else rest).append(member)
    return group, rest


def _make_offer(context, call, member, expires_at, now):
    try:
        with transaction.atomic():
            CallSession.objects.filter(pk=call.pk).update(
                initiated_by_id=member.user_id, status=CallStatus.RINGING, offer_expires_at=expires_at, updated_at=now,
            )
    except IntegrityError as error:
        if getattr(getattr(error.__cause__, "diag", None), "constraint_name", None) != "uniq_unfinished_call_initiator":
            raise
        # Another organization may have reserved this employee in the meantime.
        return False
    CallParticipant.objects.create(
        organization_id=call.organization_id, call_session=call, side=ParticipantSide.STAFF, user_id=member.user_id,
    )
    CallOffer.objects.create(
        organization_id=call.organization_id, call_session=call, user_id=member.user_id, offered_at=now,
    )
    title_key = "calls.customer_video_request" if call.kind == "VIDEO" else "calls.customer_audio_request"
    notify(
        context=context, type=NotificationType.OPERATOR_REQUESTED, audience=NotificationAudience.USER,
        audience_group=call.conversation.group, recipient_user=member.user, title=t(title_key), title_key=title_key,
        target_id=call.conversation_id, source_type="call_session", source_id=call.pk,
    )
    return True


def _release_offer(call):
    previous = call.initiated_by_id
    call.participants.filter(side=ParticipantSide.STAFF).delete()
    call.initiated_by_id = None
    call.offer_expires_at = None
    call.status = CallStatus.REQUESTED
    call.save(update_fields=["initiated_by", "offer_expires_at", "status", "updated_at"])
    return previous


def _dispatch_locked(context, changed):
    now = timezone.now()
    waiting = []
    expired = 0
    pending = (_waiting_calls(context.organization_id)
        .select_related("conversation", "conversation__group", "delivery_connection", "delivery_connection__channel")
        .select_for_update(of=("self",)).order_by("requested_at", "pk"))
    for call in pending:
        if call.queue_deadline <= now or call.conversation.lifecycle != LifecycleState.OPEN:
            transition_call(call_session_id=call.pk, target_status=CallStatus.MISSED, ended_by=CallEndedBy.TIMEOUT)
            changed.add(call.initiated_by_id)
            expired += 1
        elif call.status == CallStatus.REQUESTED:
            waiting.append(call)
        elif call.offer_expires_at is None or call.offer_expires_at <= now:
            changed.add(_release_offer(call))
            waiting.append(call)

    available = _available_staff(context.organization_id) if waiting else []
    for call in waiting:
        if not available:
            break
        policy = call_queue_policy(call.delivery_connection)
        channel_group = call.delivery_connection.channel.group_id
        group_ids = policy.group_ids or ((channel_group,) if channel_group else ())
        for member in _candidates(call, available, group_ids):
            try:
                ensure_conversation_call_access(user=member, conversation=call.conversation)
            except CallAccessDenied:
                continue
            expires_at = min(call.queue_deadline, now + timedelta(seconds=policy.ring_seconds))
            if _make_offer(context, call, member, expires_at, now):
                available.remove(member)
                changed.add(member.user_id)
                break
    changed.discard(None)
    if changed:
        transaction.on_commit(lambda: notify_notifications_changed(changed))
    return expired


@transaction.atomic
def dispatch_waiting_calls(context):
    if not _waiting_calls(context.organization_id).exists():
        return 0
    lock_organization(context.organization_id)
    return _dispatch_locked(context, set())


def decline_current_offer(context, call):
    previous = _release_offer(call)
    _dispatch_locked(context, {previous})
    call.refresh_from_db()
    return call
