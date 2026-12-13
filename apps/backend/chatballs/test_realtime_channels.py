import asyncio
import socket
from uuid import uuid4

from django.conf import settings
from django.test import SimpleTestCase
from redis.exceptions import ConnectionError as RedisConnectionError

from chatballs.realtime_channels import RealtimeChannelLayer
from chatballs_backend.settings_channels import channel_layers


class RealtimeSubscriptionTests(SimpleTestCase):
    async def test_transient_and_persistent_connection_failure(self):
        # Реальный Redis из Compose. Занимаем только соединение собственного пула.
        address = settings.CACHES["default"]["LOCATION"]
        config = channel_layers(address, cloud=True, testing=False)["default"]["CONFIG"]
        layer = RealtimeChannelLayer(
            hosts=[{**config["hosts"][0], "max_connections": 1}],
            prefix="subscription-test-" + uuid4().hex,
        )
        group = "inbox"
        channel = await layer.new_channel()
        pool = layer.connection(0).connection_pool
        try:
            held = await pool.get_connection("PING")
            try:
                sock = held._writer.get_extra_info("socket")
                self.assertEqual(sock.getsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE), 1)
                self.assertEqual(sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPIDLE), 50)
                with self.assertLogs("chatballs.realtime_channels", level="WARNING") as logs:
                    with self.assertRaises(RedisConnectionError):
                        await asyncio.wait_for(layer.group_add(group, channel), timeout=2)
                self.assertEqual(len(logs.records), 1)
                with self.assertLogs("chatballs.realtime_channels", level="WARNING"):
                    joining = asyncio.create_task(layer.group_add(group, channel))
                    await asyncio.sleep(0)
            finally:
                await pool.release(held)
            await asyncio.wait_for(joining, timeout=2)
            await layer.group_send(group, {"type": "fanout"})
            self.assertEqual(await asyncio.wait_for(layer.receive(channel), timeout=2), {"type": "fanout"})
            await layer.wait_received()
            await layer.group_discard(group, channel)
        finally:
            await layer.close_pools()
