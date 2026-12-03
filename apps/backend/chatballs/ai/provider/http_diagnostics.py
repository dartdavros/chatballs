"""Transport metadata of one provider call, including failures during response parsing."""

import re
from contextvars import ContextVar
from dataclasses import dataclass, replace


@dataclass(slots=True)
class HttpReceipt:
    status: int | None = None
    request_id: str | None = None


_current: ContextVar[HttpReceipt | None] = ContextVar("provider_http_receipt", default=None)
_request_id = re.compile(r"[A-Za-z0-9._:-]{1,128}")


def observe_response(response):
    receipt = _current.get()
    if receipt is None:
        return
    status = response.status
    if isinstance(status, int) and 100 <= status <= 599:
        receipt.status = status
    value = response.headers.get("X-Request-Id") if response.headers else None
    receipt.request_id = value if isinstance(value, str) and _request_id.fullmatch(value) else None


def call_with_receipt(chat, **kwargs):
    receipt = HttpReceipt()
    token = _current.set(receipt)
    try:
        result = chat(**kwargs)
        return replace(result, http_receipt=receipt) if receipt.status is not None else result
    except Exception as error:
        if receipt.status is not None:
            error.http_receipt = receipt
        raise
    finally:
        _current.reset(token)
