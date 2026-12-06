from datetime import date

from django.utils import formats, translation

from chatballs.i18n import current_language, t, tn
from chatballs.i18n.formatting import fmt
from chatballs.notifications.models import NotificationType


def notification_text(notification, *, language=None, accepted=None):
    """Render a persisted event in the recipient's language."""
    params = notification.text_params or {}
    if notification.type == NotificationType.MONTHLY_INCOMING_LIMIT:
        return _incoming_limit_text(notification, params, language or current_language(), accepted)
    title = t(notification.title_key, language=language, **params) if notification.title_key else notification.title
    body = t(notification.body_key, language=language, **params) if notification.body_key else notification.body
    return title, body


def _incoming_limit_text(notification, params, language, accepted):
    accepted = params["accepted"] if accepted is None else accepted
    limit = params["limit"]
    reset_date = date.fromisoformat(params["reset_date"])
    with translation.override(language):
        display_date = formats.date_format(reset_date, "j E Y" if language == "ru" else "F j, Y")
    title = tn(notification.title_key, limit - accepted, language=language)
    body = t(
        notification.body_key,
        language=language,
        accepted=fmt(accepted, language=language),
        limit=fmt(limit, language=language),
        date=display_date,
    )
    return title, body
