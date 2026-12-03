from chatballs.calls.errors import CallAccessDenied
from chatballs.calls.models import CallSession, CallStatus
from chatballs.calls.permissions import ensure_call_access


def list_active_calls(context):
    if context.membership is None:
        return []
    calls = CallSession.objects.filter(
        organization_id=context.organization_id, status=CallStatus.ACTIVE,
        connected_at__isnull=False, initiated_by__isnull=False,
    ).select_related("initiated_by", "conversation__contact", "conversation__channel").order_by("connected_at", "pk")
    items = []
    for call in calls:
        try:
            ensure_call_access(user=context.membership, call_session=call)
        except CallAccessDenied:
            continue
        contact = call.conversation.contact
        items.append({
            "id": str(call.pk), "contactName": contact.name if contact else "",
            "staffName": call.initiated_by.full_name or call.initiated_by.email,
            "connectedAt": call.connected_at.isoformat(),
        })
    return items
