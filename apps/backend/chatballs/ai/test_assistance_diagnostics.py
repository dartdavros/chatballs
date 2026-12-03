from email.message import Message
from io import BytesIO
from urllib.error import HTTPError, URLError
from urllib.response import addinfourl

import pytest

from chatballs.ai.assistance_diagnostics import failure_details
from chatballs.ai.provider.base import ChatResult, ProviderError, ProviderRejected
from chatballs.ai.provider.http_diagnostics import call_with_receipt, observe_response


def test_http_rejection_keeps_only_safe_diagnostic_fields():
    headers = Message()
    headers["X-Request-Id"] = "req-42"
    response = HTTPError("https://example.test", 402, "sensitive detail", headers, None)

    def rejected():
        observe_response(response)
        raise ProviderRejected("sensitive provider body") from response

    with pytest.raises(ProviderRejected) as caught:
        call_with_receipt(rejected)
    assert failure_details(caught.value) == "error_type=HTTPError http_status=402 X-Request-Id=req-42"


def test_timeout_after_headers_and_empty_reply_keep_their_own_receipt():
    headers = Message()
    headers["X-Request-Id"] = "req-200"
    with addinfourl(BytesIO(), headers, "https://example.test", code=200) as response:
        def empty():
            observe_response(response)
            return ChatResult("", "model", 1, 1)

        assert failure_details(None, call_with_receipt(empty)) == "error_type=EmptyReply http_status=200 X-Request-Id=req-200"
        headers.replace_header("X-Request-Id", "bad header value")

        def timeout():
            observe_response(response)
            raise ProviderError("body") from URLError(TimeoutError())

        with pytest.raises(ProviderError) as caught:
            call_with_receipt(timeout)
        assert failure_details(caught.value) == "error_type=TimeoutError http_status=200 X-Request-Id=-"
