import re

from django.conf import settings

from chatballs.ai.provider.base import ProviderError
from chatballs.ai.provider.openai_http import get_json

_DECIMAL_AMOUNT = re.compile(r"-?[0-9]+(?:\.[0-9]+)?")


def read_balance(*, base_url: str, secret: str, proxy_url: str) -> dict[str, str] | None:
    try:
        payload = get_json(
            base_url=base_url, path="/balance", api_key=secret,
            timeout=settings.CHATBALLS_AI_REQUEST_TIMEOUT, proxy_url=proxy_url,
        )
    except ProviderError:
        return None
    if not isinstance(payload, dict) or payload.get("currency") != "RUB":
        return None
    amount = payload.get("available")
    if not isinstance(amount, str) or not _DECIMAL_AMOUNT.fullmatch(amount):
        return None
    return {"amount": amount, "currency": "RUB"}
