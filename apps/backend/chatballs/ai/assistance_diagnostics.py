"""Safe failure details for the worker log and the draft's LLM invocation history."""

import logging
from dataclasses import replace
from urllib.error import HTTPError, URLError

from chatballs.ai.assistance_models import ReplyAssistanceError
from chatballs.ai.provider.base import ProviderError

logger = logging.getLogger(__name__)


def failure_cause(error):
    while isinstance(error, ProviderError) and error.__cause__ is not None:
        error = error.__cause__
    if isinstance(error, URLError) and not isinstance(error, HTTPError) and isinstance(error.reason, OSError):
        error = error.reason
    return error


def failure_details(error, result=None):
    receipt = getattr(error, "http_receipt", None) or getattr(result, "http_receipt", None)
    cause = failure_cause(error)
    kind = type(cause).__name__ if cause is not None else "EmptyReply"
    return (f"error_type={kind} http_status={getattr(receipt, 'status', None) or '-'} "
            f"X-Request-Id={getattr(receipt, 'request_id', None) or '-'}")


def log_failure(suggestion_id, error, result=None):
    logger.warning("AI draft failed suggestion_id=%s %s", suggestion_id, failure_details(error, result))


def safe_invocation_answer(answer):
    if answer.error is None and not any(item.error for item in answer.rounds):
        return answer
    def safe_error(error, result):
        if error is None:
            return None
        return ProviderError(f"{ReplyAssistanceError.GENERATION_FAILED} {failure_details(error, result)}")

    return replace(answer, error=safe_error(answer.error, answer.result), rounds=tuple(
        replace(item, error=safe_error(item.error, item.result)) for item in answer.rounds
    ))
