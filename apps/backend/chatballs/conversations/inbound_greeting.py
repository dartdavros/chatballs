"""Queue the configured greeting for a messenger without requesting an AI turn."""

from chatballs.ai.greeting import agent_greeting, substitute_greeting
from chatballs.conversations.models import Message, MessageAuthor
from chatballs.events.services import DomainEvent, enqueue_event
from chatballs.i18n import customer_language, t
from chatballs.integrations.models import IntegrationProvider

GREETING_DELIVERY = "conversation.greeting_delivery"
MESSENGERS = {IntegrationProvider.TELEGRAM, IntegrationProvider.MAX, IntegrationProvider.VK}


def _is_start(connection, text: str) -> bool:
    words = text.split(maxsplit=1)
    if not words:
        return False
    command, separator, recipient = words[0].casefold().partition("@")
    username = str(connection.config.get("bot_username") or "").lstrip("@").casefold()
    return command == "/start" and (not separator or bool(recipient and recipient == username))


def queue_inbound_greeting(*, context, conversation, identity, integration, inbound, first_contact) -> bool:
    """Return whether the greeting handled the /start command itself."""
    if integration.provider not in MESSENGERS:
        return False
    start = _is_start(integration, inbound.text)
    if not (first_contact or start):
        return False
    greeting = agent_greeting(conversation.channel)
    if not greeting:
        return False
    name = inbound.display_name.strip() or identity.display_name.strip()
    text = substitute_greeting(greeting, {"name": name})
    if not text:
        text = t("webchat.default_greeting", language=customer_language(context.organization))
    message = Message.objects.create(conversation=conversation, author_type=MessageAuthor.SYSTEM, text=text)
    enqueue_event(DomainEvent(
        aggregate_type="Conversation",
        aggregate_id=str(conversation.pk),
        event_type=GREETING_DELIVERY,
        payload={"messageId": message.pk, "identityId": identity.pk, "chatId": inbound.chat_id},
        tenant_context=context,
    ))
    return start
