"""Адреса TURN и STUN для установки и клиентов WebRTC."""
from django.conf import settings

from chatballs.identity.instance_settings import InstanceSettings, public_host


def parse_turn_urls(value: str) -> list[str]:
    """Старые установки хранят адреса через запятую, новые — по одному на строку."""
    return [url.strip() for url in value.replace(",", "\n").splitlines() if url.strip()]


# Порт relay в коробке: на нём coturn слушает и TURN, и STUN (compose.yaml).
TURN_PORT = 3478


def default_turn_urls(host: str = "") -> list[str]:
    """Адреса relay, которые работают в коробке без единой настройки.

    Relay стоит на том же сервере и на том же адресе, что и сама установка, —
    адрес известен с мастера первого запуска, и заставлять человека вписывать
    его руками незачем. UDP идёт первым, TCP — запасным для сетей, где UDP
    режут.
    """
    host = host or public_host()
    if not host:
        return []
    return [
        f"turn:{host}:{TURN_PORT}?transport=udp",
        f"turn:{host}:{TURN_PORT}?transport=tcp",
    ]


def default_stun_urls(host: str = "") -> list[str]:
    """STUN отдаёт тот же coturn на том же порту."""
    host = host or public_host()
    return [f"stun:{host}:{TURN_PORT}"] if host else []


def turn_config() -> tuple[list[str], int]:
    """Адреса TURN и время жизни credentials.

    Порядок: переменная окружения (если её всё-таки задали), затем то, что
    владелец вписал в «Настройки», затем адреса коробки по адресу установки.
    Пустой список остаётся только там, где адрес установки ещё не известен.
    """

    if settings.CHATBALLS_CALL_TURN_URLS:
        return list(settings.CHATBALLS_CALL_TURN_URLS), settings.CHATBALLS_CALL_TURN_TTL_SECONDS
    try:
        row = InstanceSettings.objects.filter(pk=InstanceSettings.SINGLETON_PK).first()
    except Exception:
        # Нет БД (юнит-тест без базы, ранние миграции) — берём то, что в
        # настройках процесса.
        return [], settings.CHATBALLS_CALL_TURN_TTL_SECONDS
    urls = parse_turn_urls(row.turn_urls) if row is not None else []
    if not urls:
        return default_turn_urls(), settings.CHATBALLS_CALL_TURN_TTL_SECONDS
    return urls, row.turn_ttl_seconds or settings.CHATBALLS_CALL_TURN_TTL_SECONDS
