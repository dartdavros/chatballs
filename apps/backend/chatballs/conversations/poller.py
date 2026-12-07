import logging

from django.db.models import Q

from chatballs.conversations import transports
from chatballs.conversations.email_inbound import ingest_email_continuation
from chatballs.conversations.ingest import ingest_inbound
from chatballs.i18n import customer_language, t
from chatballs.integrations.models import Integration
from chatballs.platform.selection_access import selected_ids
from chatballs.platform.usage import IncomingUnavailable

logger = logging.getLogger(__name__)


def poll_all_messengers(context) -> int:
    """Poll bound messengers and agent-independent mailboxes; return ingested count."""
    selected = selected_ids(context.organization_id, "integrations")
    # Сервисные боты уведомлений поллятся отдельно (notifications.binding).
    # Фильтр по config — в Python: JSON-lookup в .exclude() отбрасывает и строки
    # без ключа purpose (NULL в SQL), т.е. все клиентские боты.
    integrations = [
        integration
        for integration in Integration.objects.filter(
            organization=context.organization,
            provider__in=transports.SUPPORTED_PROVIDERS,
            is_active=True,
        ).filter(
            Q(channel__isnull=False, channel__is_active=True)
            | Q(provider="EMAIL", kind="MESSENGER"),
        ).exclude(secret="").select_related("channel")
        if integration.config.get("purpose") != "notifications"
        # Демо-подключения из демо-набора: токены ненастоящие, опрашивать нечего.
        and not integration.config.get("demoSeed")
        # Подключение вне выбора понижения сохраняется, но не используется.
        and (selected is None or integration.id in selected)
    ]
    total = 0
    for integration in integrations:
        messages, new_marker = transports.poll(integration)
        notified = False
        for inbound in messages:
            try:
                if _ingest_polled(integration, inbound):
                    total += 1
            except IncomingUnavailable as error:
                if error.get_codes() == "incoming_limit":
                    # Одно уведомление на цикл: пакет отклонённых сообщений не
                    # должен превращаться в поток одинаковых ответов отправителю.
                    if not notified:
                        notified = _notify_incoming_limit(integration, inbound)
                    continue
                break
            except Exception:  # pragma: no cover
                logger.exception("Ingest failed for integration %s", integration.id)
                break
        else:
            if new_marker and new_marker != integration.poll_marker:
                integration.poll_marker = new_marker
                integration.save(update_fields=["poll_marker", "updated_at"])
    return total


def _notify_incoming_limit(integration, inbound) -> bool:
    """Сообщить отправителю, что обращение не принято (лимит Cloud).

    По возможности: сбой уведомления не должен останавливать опрос и не должен
    сдвигать курсор мимо сообщений, которые так и не были приняты. Отклонённые
    обращения не накапливаются — уведомление отправляется сразу и один раз.
    """
    text = t(
        "conversations.incoming_limit_notice",
        language=customer_language(integration.organization),
    )
    try:
        transports.send_reply(integration, chat_id=inbound.chat_id, user_id=inbound.user_id, text=text)
    except Exception:  # pragma: no cover - сбой транспорта не должен ломать опрос
        logger.exception("Incoming limit notice failed for integration %s", integration.id)
    return True


def _ingest_polled(integration, inbound) -> bool:
    if integration.provider == "EMAIL" and (
        not integration.channel_id or not integration.channel.is_active
    ):
        # Канал письма-продолжения берётся из исходного WEB-диалога.
        # Без обычного маршрута новые несвязанные письма не создают обращений.
        return ingest_email_continuation(integration, inbound)
    ingest_inbound(integration, inbound)
    return True
