from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import APIException

from chatballs.conversations.models import Message
from chatballs.i18n import t
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.platform.usage_alerts import notify_pilot_threshold
from chatballs.platform.usage_model import InboundUsage
from chatballs.platform.usage_period import period_bounds, usage_in_period


class IncomingUnavailable(APIException):
    status_code = 409


def _already_started(records, conversation):
    return conversation is not None and (
        records.filter(conversation_id=conversation.pk).exists()
        or Message.objects.filter(conversation=conversation, author_type="CONTACT").exists()
    )


def _require_capacity(terms, records, now):
    if terms is None:
        raise IncomingUnavailable(t("identity.cloud_terms_pending"), code="terms_pending")
    limits = terms.snapshot["limits"]
    if not limits["hard_incoming_limit"]:
        return None
    limit = limits["incoming"]
    start, end = period_bounds(terms.snapshot["period"], now)
    total = usage_in_period(records, start, end).count()
    if total >= limit:
        raise IncomingUnavailable(t("identity.cloud_incoming_limit"), code="incoming_limit")
    return total, limit, end


def incoming_unavailable_reason(organization_id, conversation):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return None
    records = InboundUsage.objects.filter(organization_id=organization_id)
    if _already_started(records, conversation):
        return None
    terms = OrganizationTerms.objects.filter(pk=organization_id).first()
    try:
        _require_capacity(terms, records, timezone.now())
    except IncomingUnavailable as error:
        return error.get_codes()
    return None


def incoming_available(organization_id, conversation):
    return incoming_unavailable_reason(organization_id, conversation) is None


def record_first_incoming(conversation):
    """Called with the organization locked, before writing the incoming message or call."""
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" or conversation.is_test:
        return
    records = InboundUsage.objects.filter(organization_id=conversation.organization_id)
    if _already_started(records, conversation):
        return
    terms = OrganizationTerms.objects.filter(pk=conversation.organization_id).first()
    now = timezone.now()
    capacity = _require_capacity(terms, records, now)
    records.create(
        organization_id=conversation.organization_id,
        conversation_id=conversation.pk,
        received_at=now,
        terms_version=terms.version,
    )
    if capacity is not None:
        accepted, limit, resets_at = capacity
        notify_pilot_threshold(conversation, accepted + 1, limit, resets_at)
