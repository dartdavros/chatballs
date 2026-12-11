import hashlib
import json

from chatballs.conversations.history_selectors import customer_visible_messages
from chatballs.conversations.models import Message, MessageAuthor
from chatballs.platform.history_access import visible_messages


def analysis_history(organization_id, conversation_id):
    records = customer_visible_messages(Message.objects.filter(
        organization_id=organization_id, conversation_id=conversation_id,
        author_type__in=(MessageAuthor.CONTACT, MessageAuthor.OPERATOR, MessageAuthor.AI),
        system_event="",
    ))
    return visible_messages(records, organization_id)


def visible_snapshot_ids(job):
    return set(analysis_history(job.organization_id, job.conversation_id).filter(
        pk__in=[item["id"] for item in job.history_snapshot],
    ).values_list("pk", flat=True))


def snapshot_revision(snapshot):
    encoded = json.dumps(snapshot, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def without_derived_text(data):
    if "conclusions" not in data:
        return data
    return {**data, "conclusions": [{**row, "explanation": "", "recommendations": []}
                                    for row in data["conclusions"]]}


def public_history_snapshot(conversation, completed_at):
    """Explicit allowlist; internal metadata and system events never enter AI input.

    Comments live in a separate table; customer visibility also excludes
    operator-only records before the snapshot is materialized.
    """
    messages = analysis_history(conversation.organization_id, conversation.pk).filter(
        created_at__lte=completed_at,
    ).select_for_update(of=("self",)).order_by("created_at", "id")
    snapshot = [
        {"id": message.pk, "author_type": message.author_type,
         "author_user_id": message.author_user_id, "created_at": message.created_at.isoformat(),
         "kind": message.kind, "text": message.text, "content_html": message.content_html,
         "transcript": message.transcript, "duration_seconds": message.duration_seconds,
         "attachment_name": message.attachment_name, "attachment_content_type": message.attachment_content_type}
        for message in messages
    ]
    return snapshot, snapshot_revision(snapshot)
