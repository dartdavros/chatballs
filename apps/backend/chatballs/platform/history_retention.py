"""Удаление содержимого переписки, скрытой дольше срока хранения (Cloud).

Скрытая переписка хранится в рабочем хранилище ещё 30 дней, затем текст и
файлы удаляются. Отсчёт начинается в момент, когда сообщение вышло за срок
доступа действующего тарифа или было скрыто понижением. Повышение тарифа
открывает сохранённую переписку, но удалённое из хранилища не возвращает.

Резервные копии сюда не входят: их истечение обеспечивает эксплуатация
(см. Chatballs-Cloud-Tariffs → «История и вложения»).
"""

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from chatballs.conversations.models import Message
from chatballs.conversations.retention_models import RetainedMediaDeletion
from chatballs.identity.operation_modes import lock_organization
from chatballs.platform.history_access import HistoryTermsPending, history_window_start
from chatballs.platform.media_retention import drain
from chatballs.platform.terms_model import HistoryWindowChange

# Сколько скрытая переписка остаётся в рабочем хранилище.
RETENTION_AFTER_HIDING = timedelta(days=30)


def _apply_window(messages, start, changed_at):
    messages.filter(hidden_since__isnull=False, created_at__gte=start).update(hidden_since=None)
    messages.filter(hidden_since__isnull=True, created_at__lt=start).update(hidden_since=changed_at)


@transaction.atomic
def cleanup(context, *, limit=200):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return 0
    transaction.on_commit(lambda: drain(context, limit * 2), robust=True)
    # Delivery serializes on the organization. The worker can read terms but
    # has no UPDATE privilege on them, even for SELECT ... FOR UPDATE.
    lock_organization(context.organization_id)
    now = timezone.now()
    try:
        start = history_window_start(context.organization_id, now)
    except HistoryTermsPending:
        return 0
    messages = Message.including_tests.filter(organization_id=context.organization_id, content_cleared_at__isnull=True)
    if start is None:
        return 0
    # Even a brief upgrade between maintenance runs breaks continuous hiding.
    # Delivery and cleanup share the organization lock. A rollback preserves
    # both the pending boundaries and the original message timestamps.
    changes = HistoryWindowChange.objects.filter(organization_id=context.organization_id).order_by("pk")
    for change in changes:
        _apply_window(messages, change.window_start, change.changed_at)
    if changes:
        changes.delete()
    _apply_window(messages, start, now)
    expired = list(
        messages.select_for_update().filter(
            hidden_since__lte=now - RETENTION_AFTER_HIDING,
        ).order_by("hidden_since")[:limit]
    )
    RetainedMediaDeletion.objects.bulk_create([
        RetainedMediaDeletion(organization_id=context.organization_id, object_key=field.name)
        for message in expired for field in (message.audio, message.attachment) if field.name
    ])
    Message.including_tests.filter(pk__in=[message.pk for message in expired]).update(
        text="", content_html="", transcript="", presentation={}, template_snapshot={},
        system_params={}, attachment="", attachment_name="", attachment_content_type="",
        attachment_size=0, audio="", audio_content_type="", duration_seconds=0,
        content_cleared_at=now,
    )
    return len(expired)
