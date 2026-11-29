import re

from django.conf import settings

from chatballs.ai.provider.base import ProviderError
from chatballs.ai.provider.openai_http import get_json
from chatballs.integrations.models import Integration, IntegrationProvider
from chatballs.integrations.openai_urls import normalize_base_url
from chatballs.integrations.provider_presets import COMPATIBLE_PRESETS

_DECIMAL_AMOUNT = re.compile(r"-?[0-9]+(?:\.[0-9]+)?")


def chatrouter_connection(integration: Integration) -> tuple[str, str, str]:
    base_url = integration.config.get("base_url") or COMPATIBLE_PRESETS[IntegrationProvider.CHATROUTER]
    return normalize_base_url(base_url), integration.secret, integration.config.get("proxy_url", "")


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
