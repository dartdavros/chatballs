"""Срок хранения переписки по тарифу (Cloud).

Срок отсчитывается от даты каждого сообщения; одно правило действует при
просмотре истории, поиске, экспорте и скачивании файла по прямой ссылке.
В Self-hosted ограничения нет — переписка хранится целиком.

Значение приходит в условиях организации (`limits.history_months`). Пока
условий нет, ограничивать нечем: в этот момент у организации ещё нет ни
переписки, ни действующего срока.
"""

from calendar import monthrange

from django.conf import settings
from django.utils import timezone

from chatballs.platform.terms_model import OrganizationTerms


def _shift_months(value, months):
    """Календарный сдвиг назад на месяцы с сохранением дня (как в тарифах)."""
    index = value.year * 12 + value.month - 1 - months
    year, month_index = divmod(index, 12)
    day = min(value.day, monthrange(year, month_index + 1)[1])
    return value.replace(year=year, month=month_index + 1, day=day)


def history_window_start(organization_id, now=None):
    """Ранняя граница доступа к переписке; None — ограничения нет."""
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return None
    months = (
        OrganizationTerms.objects.filter(pk=organization_id)
        .values_list("snapshot__limits__history_months", flat=True)
        .first()
    )
    if not months:
        return None
    return _shift_months(now or timezone.now(), months)


def visible_messages(messages, organization_id, now=None):
    """Ограничить выборку сообщений сроком хранения организации.

    Удалённое содержимое (после 30 дней скрытия) не возвращается: повышение
    тарифа открывает сохранённую переписку, но не восстановленную из копий.
    """
    messages = messages.filter(content_cleared_at__isnull=True)
    start = history_window_start(organization_id, now=now)
    return messages if start is None else messages.filter(created_at__gte=start)


def message_is_visible(message, now=None):
    """Точечная проверка того же правила для уже загруженного сообщения."""
    if message.content_cleared_at is not None:
        return False
    start = history_window_start(message.organization_id, now=now)
    return start is None or message.created_at >= start
