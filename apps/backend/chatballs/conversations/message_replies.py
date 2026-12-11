from rest_framework.exceptions import ValidationError

from chatballs.conversations.models import Message, MessageAuthor
from chatballs.i18n import t
from chatballs.platform.history_access import message_is_visible, visible_messages

REPLY_AUTHORS = (MessageAuthor.CONTACT, MessageAuthor.OPERATOR, MessageAuthor.AI)


def reply_target_id(conversation, value, *, lock=False):
    if value is None:
        return None
    if isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 19:
        value = int(value)
    if not conversation.connection_id or conversation.connection.provider != "WEB":
        raise ValidationError({"detail": t("conversations.message_not_found")})
    targets = visible_messages(Message.objects.filter(conversation=conversation, author_type__in=REPLY_AUTHORS),
                               conversation.organization_id)
    if lock:
        targets = targets.select_for_update()
    if type(value) is not int or not 0 < value < 2**63 or not targets.filter(pk=value).exists():
        raise ValidationError({"detail": t("conversations.message_not_found")})
    return value


def reply_payload(message, *, public=False):
    target = message.reply_to
    if target is None or target.conversation_id != message.conversation_id or target.author_type not in REPLY_AUTHORS:
        return {}
    if not message_is_visible(target):
        return {}
    if public and target.ai_reply_to_id and not target.ai_delivery.get("sent"):
        return {}
    author = target.author_user if target.author_type == MessageAuthor.OPERATOR else None
    if public and not getattr(message, "reply_author_in_organization", False):
        author = None
    return {
        "replyTo": target.id,
        "replyQuote": {
            "id": target.id, "author": target.author_type,
            "authorName": author.full_name if author else "",
            "text": " ".join(target.text.split())[:240],
            "kind": target.kind, "attachmentName": target.attachment_name,
        },
    }


def quoted_content(message, content):
    """Include only customer-visible context in a model's message."""
    if not message.reply_to_id:
        return content
    target = Message.objects.filter(pk=message.reply_to_id, conversation_id=message.conversation_id,
                                    author_type__in=REPLY_AUTHORS).first()
    if not target or not message_is_visible(target) or (target.ai_reply_to_id and not target.ai_delivery.get("sent")):
        return content
    excerpt = " ".join((target.text or target.attachment_name or target.kind).split())[:240]
    return f"> {excerpt}\n\n{content}" if excerpt else content
