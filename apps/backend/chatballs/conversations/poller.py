import logging

from chatballs.conversations import poll_schedule, transports
from chatballs.conversations.email_inbound import ingest_email_continuation
from chatballs.conversations.ingest import ingest_inbound
from chatballs.i18n import customer_language, t
from chatballs.platform.selection_access import selected_ids
from chatballs.platform.usage import IncomingUnavailable

logger = logging.getLogger(__name__)


def poll_all_messengers(context, *, owner: str | None = None) -> int:
    """Опросить подключения организации, у которых подошёл срок.

    Право обработки берётся и снимается короткими транзакциями, а сетевой опрос
    идёт между ними: медленный провайдер не держит транзакцию и не мешает другим
    обработчикам взять соседние подключения. Курсор двигается только по целиком
    принятой пачке, поэтому сбой в середине не уводит позицию вперёд.
    """
    owner = owner or poll_schedule.new_owner()
    eligible = poll_schedule.eligible_queryset(
        context, selected_ids(context.organization_id, "integrations")
    )
    total = 0
    while True:
        integration = poll_schedule.claim(context, owner=owner, eligible=eligible)
        if integration is None:
            return total
        total += _poll_connection(context, integration, owner)


def _poll_connection(context, integration, owner: str) -> int:
    try:
        messages, new_marker = transports.poll(integration)
    except Exception:  # pragma: no cover - сбой провайдера не должен ронять цикл
        logger.exception("Poll failed for integration %s", integration.id)
        poll_schedule.advance(
            context, integration.id, owner=owner, failures=integration.poll_failures + 1
        )
        return 0
    accepted, complete = _ingest_batch(integration, messages)
    marker = new_marker if complete and new_marker and new_marker != integration.poll_marker else None
    # Счётчик сбоев транспорта пишется тем же обновлением, что и срок опроса.
    if not poll_schedule.advance(
        context, integration.id, owner=owner, marker=marker, failures=integration.poll_failures
    ):
        # Право обработки потеряно: курсор по чужой пачке этот обработчик не двигает.
        logger.warning("Poll schedule taken over for integration %s", integration.id)
    return accepted


def _ingest_batch(integration, messages) -> tuple[int, bool]:
    """Принять пачку. Второе значение — пачка принята целиком."""
    accepted = 0
    notified = False
    for inbound in messages:
        try:
            if _ingest_polled(integration, inbound):
                accepted += 1
        except IncomingUnavailable as error:
            if error.get_codes() == "incoming_limit":
                # Одно уведомление на цикл: пакет отклонённых сообщений не
                # должен превращаться в поток одинаковых ответов отправителю.
                if not notified:
                    notified = _notify_incoming_limit(integration, inbound)
                continue
            return accepted, False
        except Exception:  # pragma: no cover
            logger.exception("Ingest failed for integration %s", integration.id)
            return accepted, False
    return accepted, True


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
