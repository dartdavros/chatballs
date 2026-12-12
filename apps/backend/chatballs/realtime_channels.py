"""Подписка WebSocket при разрыве соединения с Redis."""
import asyncio
import logging

from channels_redis.core import RedisChannelLayer
from redis.exceptions import ConnectionError as RedisConnectionError

logger = logging.getLogger(__name__)


class RealtimeChannelLayer(RedisChannelLayer):
    async def group_add(self, group, channel):
        try:
            await super().group_add(group, channel)
        except RedisConnectionError as exc:
            # Ошибки авторизации и другие специализированные отказы не повторяем.
            if type(exc) is not RedisConnectionError:
                raise
            # redis-py удаляет оборванное соединение. Повтор безопасен только для
            # ZADD с тем же участником и EXPIRE. Отправка событий не повторяется.
            logger.warning("Redis connection failed during WebSocket subscription, retrying once")
            await asyncio.sleep(0.05)
            await super().group_add(group, channel)
