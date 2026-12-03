"""Provider calls and retries share the absolute turn deadline."""

import time
from copy import copy

from django.conf import settings

from chatballs.ai.provider.base import ProviderRejected
from chatballs.ai.provider.breakers import breaker_for
from chatballs.ai.provider.http_diagnostics import call_with_receipt
from chatballs.ai.provider.resilience import call_with_resilience


def run_chat(job):
    def remaining():
        if job.deadline is None:
            return None
        left = job.deadline - time.monotonic()
        if left <= 0:
            raise ProviderRejected("turn deadline passed")
        return left

    def invoke():
        from chatballs.ai.execution_policy import check_execution

        check_execution()
        left = remaining()
        provider = job.provider
        if left is not None and hasattr(provider, "timeout"):
            provider = copy(provider)
            provider.timeout = min(provider.timeout, left)
        tools = {"tools": job.tools} if job.tools else {}
        return call_with_receipt(provider.chat, messages=job.messages, model=job.model,
                                 params=job.params, **tools)

    def sleep(delay):
        left = remaining()
        if left is not None and delay >= left:
            raise ProviderRejected("turn deadline passed")
        time.sleep(delay)

    return call_with_resilience(
        invoke, retries=settings.CHATBALLS_AI_MAX_RETRIES if job.provider.retry_requests else 0,
        breaker=breaker_for(job.breaker_key, job.breaker_revision), sleep=sleep,
    )
