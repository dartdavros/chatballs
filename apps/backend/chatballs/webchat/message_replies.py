from rest_framework.exceptions import ValidationError

from chatballs.conversations.models import LifecycleState, MessageAuthor
from chatballs.i18n import t
from chatballs.webchat.message_selectors import session_messages


def widget_reply_target(session, data) -> int | None:
    value = data.get("replyTo")
    if value is None:
        return None
    if isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 19:
        value = int(value)
    if (
        type(value) is not int or not 0 < value < 2**63
        or not session_messages(session).filter(
            pk=value,
            conversation__lifecycle=LifecycleState.OPEN,
            author_type__in=(MessageAuthor.CONTACT, MessageAuthor.OPERATOR, MessageAuthor.AI),
        ).exists()
    ):
        raise ValidationError({"replyTo": t("conversations.message_not_found")})
    return value
