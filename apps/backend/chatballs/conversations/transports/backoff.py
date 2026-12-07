"""Пауза между попытками опроса подключения после сбоя.

Воркер опрашивает мессенджеры каждые три секунды. Подключение с отозванным
токеном или недоступным сервером отвечало ошибкой на каждый цикл и писало
её в журнал двадцать раз в минуту — журнал переставал быть читаемым, а
чужой сервер получал бессмысленный поток запросов. Теперь после сбоя
подключение пропускается с растущей паузой, а в журнал попадают только
изменения состояния: первый сбой, выход на максимальную паузу и
восстановление.

Счётчик сбоев живёт на подключении (`Integration.poll_failures`), а срок
следующей попытки назначает расписание опроса. Оба поля записываются одной
транзакцией, поэтому пауза не теряется при перезапуске процесса и общая для
всех обработчиков. Здесь остаётся только смена состояния в журнале.
"""

from __future__ import annotations

import logging

logger = logging.getLogger(__name__)

# Первая пауза — два цикла опроса, дальше удвоение до минуты. Потолок был
# четвертью часа, пока опрос и ответы AI жили в одном процессе: длинная пауза
# берегла общий цикл. Теперь опрос ничего не ждёт, а четверть часа тишины после
# одного сетевого сбоя клиент видит как «бот молчит».
FIRST_DELAY_SECONDS = 6.0
MAX_DELAY_SECONDS = 60.0


def delay_seconds(failures: int) -> float:
    """Пауза до следующей попытки после стольких сбоев подряд."""
    if failures <= 0:
        return 0.0
    return min(FIRST_DELAY_SECONDS * 2 ** (failures - 1), MAX_DELAY_SECONDS)


def record_failure(integration, error: object) -> None:
    """Отметить сбой на подключении и записать смену состояния в журнал."""
    previous = integration.poll_failures
    integration.poll_failures = previous + 1
    delay = delay_seconds(integration.poll_failures)
    if previous == 0:
        logger.warning(
            "%s poll failed for integration %s: %s (next attempt in %.0fs)",
            integration.provider, integration.id, error, delay,
        )
    elif delay >= MAX_DELAY_SECONDS and delay_seconds(previous) < MAX_DELAY_SECONDS:
        logger.warning(
            "%s poll keeps failing for integration %s: %s (retrying every %.0fs)",
            integration.provider, integration.id, error, MAX_DELAY_SECONDS,
        )


def record_success(integration) -> None:
    """Сбросить счётчик сбоев; восстановление после паузы видно в журнале."""
    previous = integration.poll_failures
    if not previous:
        return
    integration.poll_failures = 0
    logger.info(
        "%s poll recovered for integration %s after %s failure(s)",
        integration.provider, integration.id, previous,
    )
