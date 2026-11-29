"""Selection and rendering shared by the widget and messenger greetings."""

from chatballs.conversations.template_variables import TEMPLATE_TOKEN, variable_keys

MAX_GREETING_LENGTH = 4000


def agent_greeting(channel) -> str:
    agent = getattr(channel, "ai_agent", None)
    return agent.greeting.strip() if agent is not None and agent.status != "ARCHIVED" else ""


def substitute_greeting(text: str, values: dict[str, str]) -> str:
    if any(not values.get(key) for key in variable_keys(text)):
        return ""
    rendered = TEMPLATE_TOKEN.sub(lambda match: values[match[1].strip()], text)
    return rendered if len(rendered) <= MAX_GREETING_LENGTH else ""
