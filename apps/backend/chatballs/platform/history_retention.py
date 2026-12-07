"""Удаление содержимого переписки, скрытой дольше срока хранения (Cloud).

Скрытая переписка хранится в рабочем хранилище ещё 30 дней, затем текст и
файлы удаляются. Отсчёт начинается в момент, когда сообщение вышло за срок
доступа действующего тарифа или было скрыто понижением. Повышение тарифа
открывает сохранённую переписку, но удалённое из хранилища не возвращает.

Резервные копии сюда не входят: их истечение обеспечивает эксплуатация
(см. Chatballs-Cloud-Tariffs → «История и вложения»).
"""

from datetime import timedelta

from django.utils import timezone

from chatballs.conversations.models import Message
from chatballs.platform.history_access import history_window_start

# Сколько скрытая переписка остаётся в рабочем хранилище.
RETENTION_AFTER_HIDING = timedelta(days=30)


def cleanup(context, *, limit=200):
    start = history_window_start(context.organization_id)
    if start is None:
        return 0
    now = timezone.now()
    messages = Message.including_tests.filter(organization_id=context.organization_id)
    # Вернувшиеся в срок (повышение тарифа) открываются сразу и получают срок
    # заново: скрытие перестаёт быть непрерывным.
    messages.filter(
        hidden_since__isnull=False, content_cleared_at__isnull=True, created_at__gte=start,
    ).update(hidden_since=None)
    # Вышедшие за срок начинают обратный отсчёт.
    messages.filter(hidden_since__isnull=True, created_at__lt=start).update(hidden_since=now)
    expired = list(
        messages.filter(
            content_cleared_at__isnull=True, hidden_since__lte=now - RETENTION_AFTER_HIDING,
        ).order_by("hidden_since")[:limit]
    )
    for message in expired:
        # Физические файлы удаляем отдельно: storage.delete идемпотентен, а
        # пустое поле всё равно означало бы «файла нет».
        message.audio.delete(save=False)
        message.attachment.delete(save=False)
    Message.including_tests.filter(pk__in=[message.pk for message in expired]).update(
        text="", content_html="", transcript="", presentation={}, template_snapshot={},
        system_params={}, attachment="", attachment_name="", attachment_content_type="",
        attachment_size=0, audio="", audio_content_type="", duration_seconds=0,
        content_cleared_at=now,
    )
    return len(expired)
