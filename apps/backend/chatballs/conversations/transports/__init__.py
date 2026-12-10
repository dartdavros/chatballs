from functools import wraps

from chatballs.conversations.delivery_observation import observed_send
from chatballs.conversations.transports import backoff
from chatballs.conversations.transports import email as _email
from chatballs.conversations.transports import max as _max
from chatballs.conversations.transports import telegram as _telegram
from chatballs.conversations.transports import vk as _vk
from chatballs.conversations.transports import vk_send as _vk_send
from chatballs.conversations.transports.errors import PollFailed
from chatballs.i18n import t
from chatballs.integrations.models import IntegrationProvider
from chatballs.integrations.subscription_selection import connection_suspended

_POLL = {
    IntegrationProvider.MAX: _max.poll_updates,
    IntegrationProvider.TELEGRAM: _telegram.poll_updates,
    IntegrationProvider.VK: _vk.poll_updates,
    IntegrationProvider.EMAIL: _email.poll_updates,
}
def _web_noop(integration, *, chat_id: str, user_id: str, text: str) -> bool:
    # Web Chat: ответ уже сохранён в БД, браузер забирает его поллингом — внешней отправки нет.
    return True


_SEND = {
    IntegrationProvider.MAX: _max.send_text,
    IntegrationProvider.TELEGRAM: _telegram.send_text,
    IntegrationProvider.VK: _vk_send.send_text,
    IntegrationProvider.WEB: _web_noop,
    IntegrationProvider.EMAIL: _email.send_text,
}

# Запрос контакта: сообщение с кнопкой «Поделиться контактом» (TG/MAX);
# для Web форму телефона рисует сам виджет по kind=contact_request.
_CONTACT_REQUEST = {
    IntegrationProvider.MAX: _max.send_contact_request,
    IntegrationProvider.TELEGRAM: _telegram.send_contact_request,
    # ВКонтакте телефон не отдаёт и кнопки для этого не имеет — просьба
    # уходит обычным сообщением, как и почтой.
    IntegrationProvider.VK: _vk_send.send_text,
    IntegrationProvider.WEB: _web_noop,
    # Email: кнопок нет — просьба уходит обычным письмом.
    IntegrationProvider.EMAIL: _email.send_text,
}

# Подтверждение получения контакта: в TG заодно снимает reply-клавиатуру.
_CONTACT_ACK = {
    IntegrationProvider.MAX: _max.send_text,
    IntegrationProvider.TELEGRAM: _telegram.send_contact_ack,
    IntegrationProvider.VK: _vk_send.send_text,
    IntegrationProvider.WEB: _web_noop,
    IntegrationProvider.EMAIL: _email.send_text,
}

# Приглашение на онлайн-звонок: сообщение с кнопкой-ссылкой /calls/<token>
# (SPEC-CHATBALLS-0013 §7.2). Web доставляется поллингом виджета, отправки нет.
_CALL_INVITE = {
    IntegrationProvider.MAX: _max.send_call_invite,
    IntegrationProvider.TELEGRAM: _telegram.send_call_invite,
    IntegrationProvider.VK: _vk_send.send_call_invite,
}

# Провайдеры-мессенджеры, у которых есть транспорт приёма/отправки.
SUPPORTED_PROVIDERS = tuple(_POLL.keys())


def _when_connection_available(send):
    @wraps(send)
    def checked(integration, **kwargs):
        if connection_suspended(integration):
            return False
        return send(integration, **kwargs)

    return checked


def poll(integration):
    """Опрос подключения.

    Сбой транспорта не роняет цикл и не пишется в журнал на каждой попытке:
    журнал видит только смену состояния. Пауза до следующей попытки считается
    по счётчику сбоев и назначается расписанием опроса, поэтому подключение с
    паузой до цикла просто не берётся. Курсор при сбое не двигается.
    """

    if integration.config.get("demoSeed"):
        return [], integration.poll_marker
    try:
        result = _POLL[integration.provider](integration)
    except PollFailed as error:
        backoff.record_failure(integration, error)
        return [], integration.poll_marker
    backoff.record_success(integration)
    return result


@_when_connection_available
def send_reply(integration, *, chat_id: str, user_id: str, text: str) -> bool:
    if _local_demo(integration):
        return _mock_send(integration, "text", chat_id, text)
    return observed_send(_SEND[integration.provider], integration, chat_id=chat_id, user_id=user_id, text=text)


@_when_connection_available
def send_contact_request(integration, *, chat_id: str, user_id: str, text: str) -> bool:
    if _local_demo(integration):
        return _mock_send(integration, "contact_request", chat_id, text)
    return observed_send(_CONTACT_REQUEST[integration.provider], integration, chat_id=chat_id, user_id=user_id, text=text)


@_when_connection_available
def send_contact_ack(integration, *, chat_id: str, user_id: str, text: str) -> bool:
    if _local_demo(integration):
        return _mock_send(integration, "contact_ack", chat_id, text)
    return _CONTACT_ACK[integration.provider](integration, chat_id=chat_id, user_id=user_id, text=text)


@_when_connection_available
def send_call_invite(integration, *, chat_id: str, user_id: str, text: str, url: str) -> bool:
    if _local_demo(integration):
        return _mock_send(integration, "call", chat_id, text, url=url)
    sender = _CALL_INVITE.get(integration.provider)
    if sender is None:
        return False
    return sender(integration, chat_id=chat_id, user_id=user_id, text=text, url=url)


# Голосовые (дизайн-базлайн v2, кадр H): скачивание входящих — TG (file_id) и
# MAX (прямой url) — web-виджет шлёт байты сразу; отправка операторских
# голосовых — Telegram, MAX и Web (доставка поллингом виджета).

def _web_voice_noop(integration, *, chat_id: str, user_id: str, content: bytes, content_type: str, duration: int) -> bool:
    # Web Chat: голосовое уже сохранено в БД, браузер заберёт его поллингом.
    return True


_VOICE_SEND = {
    IntegrationProvider.TELEGRAM: _telegram.send_voice,
    IntegrationProvider.MAX: _max.send_voice,
    IntegrationProvider.WEB: _web_voice_noop,
    # Почта: письмо с аудио-вложением.
    IntegrationProvider.EMAIL: _email.send_voice,
}


# Файлы и фото: приём — TG (file_id), MAX (url), почта и web-виджет (байты);
# отправка — Telegram (sendDocument/sendPhoto), MAX (/uploads), почта (вложение),
# Web (доставка поллингом виджета).

def _web_file_noop(integration, *, chat_id: str, user_id: str, content: bytes, filename: str, content_type: str, caption: str = "") -> bool:
    return True


_FILE_SEND = {
    IntegrationProvider.TELEGRAM: _telegram.send_file,
    IntegrationProvider.MAX: _max.send_file,
    IntegrationProvider.VK: _vk_send.send_file,
    IntegrationProvider.EMAIL: _email.send_file,
    IntegrationProvider.WEB: _web_file_noop,
}


def download_file(integration, inbound_file) -> tuple[bytes, str]:
    if inbound_file.content:
        return inbound_file.content, inbound_file.content_type or "application/octet-stream"
    if _local_demo(integration):
        raise ValueError(t("conversations.file_download_unsupported"))
    if integration.provider == IntegrationProvider.TELEGRAM and inbound_file.file_id:
        content, guessed = _telegram.download_file(integration, inbound_file.file_id)
        return content, inbound_file.content_type or guessed
    if integration.provider == IntegrationProvider.MAX and inbound_file.url:
        return _max.download_file(integration, inbound_file.url, inbound_file.content_type)
    if integration.provider == IntegrationProvider.VK and inbound_file.url:
        return _vk.download_file(integration, inbound_file.url, inbound_file.content_type)
    raise ValueError(t("conversations.file_download_unsupported"))


def supports_file_send(integration) -> bool:
    return integration.provider in _FILE_SEND


@_when_connection_available
def send_file(integration, *, chat_id: str, user_id: str, content: bytes, filename: str, content_type: str, caption: str = "") -> bool:
    if _local_demo(integration):
        return _mock_send(integration, "attachment", chat_id, caption, filename=filename, size=len(content))
    sender = _FILE_SEND.get(integration.provider)
    if sender is None:
        return False
    return observed_send(
        sender, integration,
        chat_id=chat_id,
        user_id=user_id,
        content=content,
        filename=filename,
        content_type=content_type,
        caption=caption,
    )


# Фото контакта (chatballs.conversations.contact_avatars): MAX отдаёт адрес в
# профиле отправителя, Telegram — только по отдельному запросу к API.


def avatar_source(integration, inbound) -> str:
    """Чем определяется «то же самое фото» у этого провайдера.

    Пока значение не изменилось, фото не перекачивается. У MAX это адрес из
    апдейта, у Telegram — сам отправитель: апдейт про фото ничего не говорит,
    и спрашивать API на каждое сообщение было бы расточительством.
    """
    if integration.provider == IntegrationProvider.TELEGRAM:
        return f"tg:{inbound.user_id}" if inbound.user_id else ""
    return inbound.avatar_url


def download_avatar(integration, inbound) -> tuple[bytes, str] | None:
    """Фото отправителя: (байты, ключ источника). None — фото у провайдера нет."""
    if _local_demo(integration):
        return None
    source = avatar_source(integration, inbound)
    if not source:
        return None
    if integration.provider == IntegrationProvider.TELEGRAM:
        content = _telegram.download_profile_photo(integration, inbound.user_id)
        return (content, source) if content else None
    if integration.provider == IntegrationProvider.MAX and inbound.avatar_url:
        content, _content_type = _max.download_file(integration, inbound.avatar_url, "")
        return (content, source) if content else None
    if integration.provider == IntegrationProvider.VK and inbound.avatar_url:
        content, _content_type = _vk.download_file(integration, inbound.avatar_url, "")
        return (content, source) if content else None
    return None


def download_voice(integration, inbound) -> tuple[bytes, str]:
    if inbound.voice_content:
        return inbound.voice_content, inbound.voice_mime or "audio/webm"
    if _local_demo(integration):
        raise ValueError(t("conversations.voice_download_unsupported"))
    if integration.provider == IntegrationProvider.TELEGRAM and inbound.voice_file_id:
        return _telegram.download_voice(integration, inbound.voice_file_id)
    if integration.provider == IntegrationProvider.MAX and inbound.voice_url:
        return _max.download_voice(integration, inbound.voice_url)
    if integration.provider == IntegrationProvider.VK and inbound.voice_url:
        return _vk.download_voice(integration, inbound.voice_url, inbound.voice_mime)
    raise ValueError(t("conversations.voice_download_unsupported"))


def supports_voice_send(integration) -> bool:
    return integration.provider in _VOICE_SEND


@_when_connection_available
def send_voice(integration, *, chat_id: str, user_id: str, content: bytes, content_type: str, duration: int) -> bool:
    if _local_demo(integration):
        return _mock_send(integration, "voice", chat_id, "", duration=duration, size=len(content))
    sender = _VOICE_SEND.get(integration.provider)
    if sender is None:
        return False
    return observed_send(
        sender, integration,
        chat_id=chat_id,
        user_id=user_id,
        content=content,
        content_type=content_type,
        duration=duration,
    )


def _local_demo(integration):
    return integration.provider != IntegrationProvider.WEB and integration.config.get("demoSeed")


def _mock_send(integration, kind, chat_id, text, **details):
    from chatballs.identity.demo_seed.north_wind.mock_channels import deliver

    return deliver(integration, kind=kind, target=chat_id, text=text, **details)
