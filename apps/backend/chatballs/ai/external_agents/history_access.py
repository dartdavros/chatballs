from django.conf import settings

from chatballs.ai.external_agents.payloads import open_payload
from chatballs.conversations.audience_managers import without_suppressed
from chatballs.conversations.models import Message
from chatballs.platform.history_access import visible_messages


def sources(organization_id, conversation_id):
    rows = without_suppressed(Message.including_tests.filter(
        organization_id=organization_id, conversation_id=conversation_id,
    ))
    return visible_messages(rows, organization_id)


def permitted_items(row, items):
    if not items:
        return []
    records = sources(row.organization_id, row.conversation_id)
    replies = dict(records.filter(pk__in=[int(item["id"]) for item in items]).values_list("pk", "reply_to_id"))
    targets = {target for target in replies.values() if target}
    visible_targets = set(records.filter(pk__in=targets).values_list("pk", flat=True)) if targets else set()
    hidden_quotes = [pk for pk, target in replies.items() if target and target not in visible_targets]
    original_text = {
        pk: transcript if kind == "voice" else text
        for pk, kind, text, transcript in records.filter(pk__in=hidden_quotes).values_list("pk", "kind", "text", "transcript")
    } if hidden_quotes else {}
    result = []
    for item in items:
        pk = int(item["id"])
        if pk not in replies:
            continue
        if pk in original_text:
            content = item["content"]
            field = "text" if "text" in content else "caption"
            text = content.get(field) or ""
            if text != original_text[pk] and text.startswith("> "):
                # quoted_content adds a single-line excerpt and a blank line.
                # Keep the newer message's frozen body when its quote expires.
                _, separator, body = text.partition("\n\n")
                if not separator:
                    continue
                item = {**item, "content": {**content, field: body}}
        result.append(item)
    return result


def request_history_permitted(row):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" or row.state in ("accepted", "processing"):
        return True
    if not row.snapshot_ciphertext:
        return sources(row.organization_id, row.conversation_id).filter(pk=row.trigger_id).exists()
    snapshot = open_payload(row.snapshot_ciphertext)
    trigger = snapshot["trigger"]
    items = [*snapshot["context"]["history"]["messages"],
             {"id": trigger["messageId"], "content": {"text": trigger["text"]}}]
    return permitted_items(row, items) == items
