"""Приём входящих из подключений (M2a).

Одно входящее -> контакт/диалог/сообщение -> заявка на ход AI, если диалог
ведёт агент. Повторы отсекаются через InboxEvent.

Обращений наружу здесь нет и быть не должно: приём вызывают цикл опроса
мессенджеров и HTTP-запрос виджета, и ждать провайдера ни тот, ни другой не
может. Ответ считает роль событий (chatballs.conversations.ai_turn).
"""

from __future__ import annotations

import logging

from django.db import transaction
from django.utils import timezone

from chatballs.channels.models import Channel
from chatballs.conversations import transports
from chatballs.conversations.ai_turn import request_ai_turn
from chatballs.conversations.contact_avatars import refresh_contact_avatar
from chatballs.conversations.domain_events import (
    operation_key,
    record_fact,
    record_public_reply,
    record_queue_entry,
)
from chatballs.conversations.inbound_dedup import _already_processed as _already_processed
from chatballs.conversations.inbound_dedup import already_processed_inbound
from chatballs.conversations.inbound_greeting import queue_inbound_greeting
from chatballs.conversations.inbound_media import _store_attachment, _store_voice
from chatballs.conversations.inbound_notifications import notify_inbound
from chatballs.conversations.models import (
    ConnectionIdentity,
    Contact,
    ControlMode,
    Conversation,
    ExpectedResponder,
    LifecycleState,
    Message,
    MessageAuthor,
    MessageKind,
)
from chatballs.conversations.queue import QUEUE_FIELDS, enter_queue
from chatballs.conversations.rules.planning import customer_message_received
from chatballs.conversations.transports.base import InboundMessage
from chatballs.i18n import customer_language, t
from chatballs.identity.operation_modes import autonomous_allowed, lock_organization
from chatballs.integrations.telegram_sender import private_telegram_sender
from chatballs.notifications.models import NotificationAudience, NotificationType
from chatballs.notifications.services import notify
from chatballs.tenancy.context import TenantContext

logger = logging.getLogger(__name__)


class InvalidInboundReply(ValueError):
    pass


@transaction.atomic
def ingest_inbound(integration, inbound: InboundMessage) -> None:
    organization = lock_organization(integration.organization_id)
    from chatballs.conversations.email_inbound import ingest_email_continuation

    if ingest_email_continuation(integration, inbound):
        return
    # A poll batch can reuse the integration and its cached channel across
    # messages. Resolve the current execution mode under the organization lock.
    channel = Channel.objects.filter(pk=integration.channel_id, organization=organization).select_related("ai_agent").first()
    if channel is None:
        logger.warning("Integration %s has no channel — inbound dropped", integration.id)
        return
    context = TenantContext.for_resource(organization)
    agent = getattr(channel, "ai_agent", None)
    ai_available = autonomous_allowed(channel, organization=organization, connection=integration)
    if not ai_available:
        # Частая причина «диалог сразу ждёт оператора»: у канала подключения нет
        # агента или он не активен. В журнале это должно быть видно одной
        # строкой, иначе настройку ищут перебором.
        logger.info(
            "Channel %s has no active AI agent (agent=%s) — conversation goes to the operator queue",
            channel.id,
            getattr(agent, "status", None),
        )
    source = f"{integration.provider.lower()}:{integration.id}"
    if already_processed_inbound(context, source, inbound):
        return

    # Явный шаринг контакта: сообщение без текста, но с телефоном.
    is_contact_share = bool(inbound.phone)
    is_voice = bool(
        inbound.voice_file_id
        or inbound.voice_url
        or inbound.voice_content
        or inbound.voice_unavailable
    )
    files = tuple(inbound.files or ())
    external_files = bool(files and ai_available and agent.execution_mode == "external"
                          and not is_contact_share and not is_voice)
    caption_on_file = external_files and not inbound.content_html
    # Файлы без текста: сообщение-контейнер не создаём, каждый файл — своя реплика.
    files_only = bool(files) and not inbound.text and not is_contact_share and not is_voice
    message_text = inbound.text or (
        f"Поделился контактом: {inbound.phone}" if is_contact_share else ""
    ) or ("Голосовое сообщение" if is_voice else "") or (
        ("Фото" if files[0].is_image else f"Файл: {files[0].name}") if files else ""
    )

    with transaction.atomic():
        identity = (
            ConnectionIdentity.objects.select_related("contact")
            .filter(connection=integration, external_user_id=inbound.user_id)
            .first()
        )
        if identity is None:
            contact = Contact.objects.create(
                organization=organization,
                name=inbound.display_name,
                avatar_url=inbound.avatar_url,
            )
            identity = ConnectionIdentity.objects.create(
                contact=contact,
                connection=integration,
                external_user_id=inbound.user_id,
                display_name=inbound.display_name,
                username=inbound.username,
            )
        elif inbound.username and identity.username != inbound.username:
            identity.username = inbound.username
            identity.save(update_fields=["username"])
        contact = identity.contact
        if is_contact_share and inbound.phone:
            if contact.phone != inbound.phone:
                contact.phone = inbound.phone
                contact.save(update_fields=["phone"])
            # Телефон подтвердило именно это подключение (ADR-CHATBALLS-0006).
            if identity.phone_verified_at is None:
                identity.phone_verified_at = timezone.now()
                identity.save(update_fields=["phone_verified_at"])
        # Адрес фото у провайдера храним как было, но показываем оператору не
        # его: страница под CSP `img-src 'self'` чужую картинку не покажет.
        if inbound.avatar_url and contact.avatar_url != inbound.avatar_url:
            contact.avatar_url = inbound.avatar_url
            contact.save(update_fields=["avatar_url"])
        refresh_contact_avatar(integration, inbound, contact)

        conversation = (
            Conversation.objects.select_for_update().filter(channel=channel, contact=contact, lifecycle=LifecycleState.OPEN)
            .order_by("-last_activity_at")
            .first()
        )
        is_new = conversation is None
        first_contact = False
        entered = False
        operation_id = operation_key(source, inbound.external_id)
        if conversation is None:
            # ADR-CHATBALLS-0002: новое сообщение после закрытия создаёт новый диалог,
            # связанный с предыдущим для навигации по истории.
            previous = Conversation.objects.filter(channel=channel, contact=contact).order_by("-created_at").first()
            first_contact = previous is None
            conversation = Conversation.objects.create(
                organization=organization,
                channel=channel,
                # Диалог наследует группу канала при создании (ADR-CHATBALLS-0043 §3).
                group=channel.group,
                connection=integration,
                contact=contact,
                external_chat_id=inbound.chat_id,
                control_mode=ControlMode.AI if ai_available else ControlMode.PAUSED,
                expected_responder=ExpectedResponder.AI if ai_available else ExpectedResponder.OPERATOR,
                waiting_since=None if ai_available else timezone.now(),
                previous_conversation=previous,
            )
            entered = not ai_available
            if previous is not None:
                record_fact(conversation, "FOLLOW_UP", operation_id=operation_id, actor_kind="CONTACT", connection=integration)
        elif inbound.chat_id and not conversation.external_chat_id:
            conversation.external_chat_id = inbound.chat_id
        if inbound.reply_to_id is not None and not Message.objects.select_for_update().filter(
            pk=inbound.reply_to_id, conversation=conversation,
        ).exists():
            raise InvalidInboundReply

        message = None
        if not (files_only or caption_on_file):
            message = Message.objects.create(
                conversation=conversation,
                author_type=MessageAuthor.CONTACT,
                kind=(
                    MessageKind.CONTACT
                    if is_contact_share
                    else MessageKind.VOICE
                    if is_voice
                    else MessageKind.TEXT
                ),
                text="" if is_voice else message_text,
                content_html=inbound.content_html,
                external_id=inbound.external_id,
                reply_to_id=inbound.reply_to_id,
            )
            if is_voice:
                _store_voice(integration, inbound, message)
        attachments = []
        for index, inbound_file in enumerate(files):
            file_message = Message.objects.create(
                conversation=conversation,
                author_type=MessageAuthor.CONTACT,
                kind=MessageKind.FILE,
                text=inbound.text if caption_on_file and index == 0 else "",
                external_id=(inbound.external_id if index == 0 and message is None
                             else f"{inbound.external_id}:file:{index}"),
                reply_to_id=inbound.reply_to_id if index == 0 and message is None else None,
            )
            _store_attachment(integration, inbound_file, file_message)
            attachments.append(file_message)
        conversation.last_activity_at = timezone.now()
        update_fields = ["external_chat_id", "last_activity_at"]
        if conversation.control_mode == ControlMode.AI and not ai_available:
            entered = enter_queue(conversation)
            update_fields.extend(QUEUE_FIELDS)
        if inbound.thread_meta:
            # Email: Message-ID последнего входящего — для ответа в тред;
            # тема диалога фиксируется по первому письму (ADR-CHATBALLS-0035).
            current = conversation.transport_meta or {}
            conversation.transport_meta = {
                **current,
                **inbound.thread_meta,
                "subject": current.get("subject") or inbound.thread_meta.get("subject", ""),
            }
            update_fields.append("transport_meta")
        greeted_start = queue_inbound_greeting(
            context=context, conversation=conversation, identity=identity, integration=integration,
            inbound=inbound, first_contact=first_contact,
        )
        if greeted_start and is_new and ai_available:
            conversation.expected_responder = ExpectedResponder.CUSTOMER
            update_fields.append("expected_responder")
        conversation.save(update_fields=update_fields)
        record_queue_entry(conversation, entered=entered, operation_id=operation_id, actor_kind="CONTACT", connection=integration)
        customer_message_received(conversation)

    notify_inbound(context=context, conversation=conversation, channel=channel,
                   contact=contact, integration=integration, inbound=inbound,
                   message_text=message_text, is_new=is_new)

    # Полученный контакт: телефон сохранён — подтверждаем (в TG заодно убираем
    # reply-клавиатуру) и не запускаем AI-ход: отвечать не на что.
    if is_contact_share:
        ack = t("conversations.contact_received", language=customer_language(organization))
        ack_message = Message.objects.create(conversation=conversation, author_type=MessageAuthor.AI if ai_available else MessageAuthor.SYSTEM, text=ack)
        if ai_available:
            record_public_reply(ack_message)
        conversation.expected_responder = ExpectedResponder.CUSTOMER if conversation.control_mode == ControlMode.AI else conversation.expected_responder
        conversation.save(update_fields=["expected_responder"])
        transports.send_contact_ack(integration, chat_id=conversation.external_chat_id, user_id=inbound.user_id, text=ack)
        return

    # Файлы без текста: отвечать не на что — диалог уходит оператору, как при
    # недоступном AI, но без имитации сбоя. Голосовое сюда не попадает: его
    # расшифровка — это обращение к провайдеру, и она идёт ходом AI.
    if files_only and not external_files:
        if conversation.control_mode == ControlMode.AI:
            entered = enter_queue(conversation)
            conversation.save(update_fields=QUEUE_FIELDS)
            record_queue_entry(conversation, entered=entered, operation_id=operation_id, actor_kind="CONTACT", connection=integration)
            if is_new:
                return
            notify(
                context=context,
                type=NotificationType.OPERATOR_REQUESTED,
                audience=NotificationAudience.OPERATORS,
                audience_group=conversation.group,
                title=f"Нужен оператор · {contact.name or 'Гость'}",
                title_key="notifications.operator_needed",
                text_params={"contact": contact.name or t("conversations.guest")},
                body=message_text[:120],
                target_id=conversation.id,
                source_type="Conversation",
                source_id=conversation.id,
                dedup_key=f"media:{conversation.id}",
            )
        return

    # Операторский канал без активного агента сразу создаёт очередь и не
    # имитирует сбой AI перед клиентом.
    if greeted_start or conversation.control_mode != ControlMode.AI:
        return

    # Ход AI — отдельная работа: обращение к модели ждёт ответа секунды и
    # десятки секунд, а приём входящих столько ждать не может. Здесь только
    # заявка; считает ход роль событий (chatballs.conversations.ai_turn).
    sender_id = private_telegram_sender(integration.provider, inbound.user_id, inbound.chat_id)
    triggers = [message] if message is not None else []
    if external_files:
        triggers.extend(attachments)
    for trigger in triggers:
        request_ai_turn(
            message=trigger,
            user_id=inbound.user_id,
            context=context,
            is_new_conversation=is_new,
            telegram_sender_id=sender_id,
        )
