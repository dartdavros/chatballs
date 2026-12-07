"""Identity forwarded only from a private Telegram inbound update."""

import re

from chatballs.integrations.models import IntegrationProvider

TELEGRAM_SENDER_HEADER = "X-Chatballs-Telegram-Sender"
_ID = re.compile(r"[1-9][0-9]{0,18}")


def valid_telegram_sender(sender: object) -> bool:
    return isinstance(sender, str) and _ID.fullmatch(sender) is not None and int(sender) < 2**63


def private_telegram_sender(provider, sender, chat_id):
    if (
        provider == IntegrationProvider.TELEGRAM
        and sender == chat_id
        and valid_telegram_sender(sender)
    ):
        return sender
    return ""


def conversation_telegram_sender(conversation, sender):
    if conversation is None or conversation.is_test or conversation.connection is None:
        return ""
    return private_telegram_sender(
        conversation.connection.provider,
        sender,
        conversation.external_chat_id,
    )


def is_telegram_sender_header(name: str) -> bool:
    return name.lower().replace("_", "-") == TELEGRAM_SENDER_HEADER.lower()


def requires_telegram_sender(config: dict) -> bool:
    return any(is_telegram_sender_header(header["name"]) for header in config.get("headers", []))
