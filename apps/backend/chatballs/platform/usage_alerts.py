from django.conf import settings
from django.utils import timezone

from chatballs.identity.policy import MANAGEMENT_ROLES
from chatballs.notifications.models import (
    Notification,
    NotificationAudience,
    NotificationLevel,
    NotificationType,
)
from chatballs.notifications.services import notify
from chatballs.notifications.text import notification_text
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.platform.usage_model import InboundUsage
from chatballs.platform.usage_period import period_bounds, usage_in_period
from chatballs.tenancy.context import TenantContext

PILOT_LIMIT = 300
PILOT_WARNING_AT = 240


def notify_pilot_threshold(conversation, accepted, limit, resets_at):
    if limit != PILOT_LIMIT or accepted < PILOT_WARNING_AT:
        return
    # The first-incoming transaction holds the same organization lock as terms delivery.
    period = resets_at.isoformat()
    if Notification.objects.filter(
        organization_id=conversation.organization_id,
        type=NotificationType.MONTHLY_INCOMING_LIMIT,
        source_id=period,
    ).exists():
        return
    notify(
        context=TenantContext.for_resource(conversation.organization),
        type=NotificationType.MONTHLY_INCOMING_LIMIT,
        audience=NotificationAudience.MANAGEMENT,
        level=NotificationLevel.WARNING,
        title="",
        title_key="notifications.monthly_incoming_limit_title",
        body_key="notifications.monthly_incoming_limit_body",
        text_params={"accepted": accepted, "limit": limit, "reset_date": resets_at.date().isoformat()},
        source_type="CloudIncomingPeriod",
        source_id=period,
    )


def active_pilot_warning(context, visible_notifications):
    if (
        settings.CHATBALLS_DELIVERY_MODE != "CLOUD"
        or context.membership is None
        or context.membership.role not in MANAGEMENT_ROLES
    ):
        return None
    snapshot = OrganizationTerms.objects.filter(pk=context.organization_id).values_list("snapshot", flat=True).first()
    if not snapshot:
        return None
    limits = snapshot["limits"]
    if not limits["hard_incoming_limit"] or limits["incoming"] != PILOT_LIMIT:
        return None
    start, end = period_bounds(snapshot["period"], timezone.now())
    warning = visible_notifications.filter(
        type=NotificationType.MONTHLY_INCOMING_LIMIT, source_id=end.isoformat()
    ).first()
    if warning is None:
        return None
    accepted = usage_in_period(
        InboundUsage.objects.filter(organization_id=context.organization_id), start, end
    ).count()
    if not PILOT_WARNING_AT <= accepted < PILOT_LIMIT:
        return None
    title, body = notification_text(warning, accepted=accepted)
    return warning, {"id": warning.pk, "title": title, "text": body, "link": ""}
