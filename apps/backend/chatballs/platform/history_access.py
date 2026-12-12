"""Срок хранения переписки по тарифу (Cloud).

Срок отсчитывается от даты каждого сообщения; одно правило действует при
просмотре истории, поиске, экспорте и скачивании файла по прямой ссылке.
В Self-hosted ограничения нет — переписка хранится целиком.

До получения корректных условий облачная история закрыта для чтения.
Физическая очистка начинается только по действующему сроку.
"""

from calendar import monthrange
from datetime import datetime

from django.conf import settings
from django.utils import timezone

from chatballs.platform.terms_model import HistoryWindowChange, OrganizationTerms


class HistoryTermsPending(Exception):
    """Cloud has no valid retention term for this organization yet."""


def _shift_months(value, months):
    """Календарный сдвиг назад на месяцы с сохранением дня (как в тарифах)."""
    index = value.year * 12 + value.month - 1 - months
    year, month_index = divmod(index, 12)
    if year < 1:
        return datetime.min.replace(tzinfo=value.tzinfo)
    day = min(value.day, monthrange(year, month_index + 1)[1])
    return value.replace(year=year, month=month_index + 1, day=day)


def record_window_change(previous, applied):
    """Called under the organization lock only for a newer terms version."""
    months = applied.snapshot["limits"]["history_months"]
    if previous is None or previous.snapshot["limits"]["history_months"] == months:
        return
    HistoryWindowChange.objects.create(
        organization_id=applied.organization_id, changed_at=applied.applied_at,
        window_start=_shift_months(applied.applied_at, months),
    )


def history_window_start(organization_id, now=None):
    """Ранняя граница доступа к переписке; None — ограничения нет."""
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return None
    months = (
        OrganizationTerms.objects.filter(pk=organization_id)
        .values_list("snapshot__limits__history_months", flat=True)
        .first()
    )
    if type(months) is not int or months < 1:
        raise HistoryTermsPending
    return _shift_months(now or timezone.now(), months)


def visible_messages(messages, organization_id, now=None):
    """Ограничить выборку сообщений сроком хранения организации.

    Удалённое содержимое (после 30 дней скрытия) не возвращается: повышение
    тарифа открывает сохранённую переписку, но не восстановленную из копий.
    """
    messages = messages.filter(content_cleared_at__isnull=True)
    try:
        start = history_window_start(organization_id, now=now)
    except HistoryTermsPending:
        return messages.none()
    return messages if start is None else messages.filter(created_at__gte=start)


def message_is_visible(message, now=None):
    """Точечная проверка того же правила для уже загруженного сообщения."""
    if message.content_cleared_at is not None:
        return False
    try:
        start = history_window_start(message.organization_id, now=now)
    except HistoryTermsPending:
        return False
    return start is None or message.created_at >= start
