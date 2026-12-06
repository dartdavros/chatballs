from calendar import monthrange
from datetime import datetime
from zoneinfo import ZoneInfo

from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import APIException

from chatballs.conversations.models import Message
from chatballs.i18n import t
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.platform.usage_model import InboundUsage


class IncomingUnavailable(APIException):
    status_code = 409


def period_bounds(period, now):
    zone = ZoneInfo("Europe/Moscow")
    start, end = (datetime.fromisoformat(period[key]).astimezone(zone) for key in ("start", "end"))
    if now < end:
        return start, end
    # Keep the calendar boundary even while Backoffice cannot deliver a new snapshot.
    anchor_day = max(start.day, end.day)
    local = now.astimezone(zone)
    month = local.year * 12 + local.month - 1

    def boundary(index):
        year, month_index = divmod(index, 12)
        day = min(anchor_day, monthrange(year, month_index + 1)[1])
        return end.replace(year=year, month=month_index + 1, day=day)

    if boundary(month) > local:
        month -= 1
    return boundary(month), boundary(month + 1)


def _already_started(records, conversation):
    return conversation is not None and (
        records.filter(conversation_id=conversation.pk).exists()
        or Message.objects.filter(conversation=conversation, author_type="CONTACT").exists()
    )


def _require_capacity(terms, records, now):
    if terms is None:
        raise IncomingUnavailable(t("identity.cloud_terms_pending"), code="terms_pending")
    limits = terms.snapshot["limits"]
    if limits["hard_incoming_limit"]:
        start, end = period_bounds(terms.snapshot["period"], now)
        total = records.filter(received_at__gte=start, received_at__lt=end).count()
        if total >= limits["incoming"]:
            raise IncomingUnavailable(t("identity.cloud_incoming_limit"), code="incoming_limit")


def incoming_available(organization_id, conversation):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return True
    records = InboundUsage.objects.filter(organization_id=organization_id)
    if _already_started(records, conversation):
        return True
    terms = OrganizationTerms.objects.filter(pk=organization_id).first()
    try:
        _require_capacity(terms, records, timezone.now())
    except IncomingUnavailable:
        return False
    return True


def record_first_incoming(conversation):
    """Called with the organization locked, before writing the incoming message or call."""
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" or conversation.is_test:
        return
    records = InboundUsage.objects.filter(organization_id=conversation.organization_id)
    if _already_started(records, conversation):
        return
    terms = OrganizationTerms.objects.filter(pk=conversation.organization_id).first()
    now = timezone.now()
    _require_capacity(terms, records, now)
    records.create(organization_id=conversation.organization_id, conversation_id=conversation.pk,
                   received_at=now, terms_version=terms.version)
