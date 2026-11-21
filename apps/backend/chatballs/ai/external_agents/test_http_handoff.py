"""Concurrent takeover against the real adapter HTTP handoff."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import Mock, patch

from django.db import close_old_connections, connection
from django.test import TransactionTestCase

from chatballs.ai.external_agents import dispatch
from chatballs.ai.external_agents.runtime_testing import RuntimeData
from chatballs.conversations.control_services import claim_conversation
from chatballs.integrations.adapters import transport

REAL_SEND = transport.GuardedTransport.send


class RequestHttpHandoffTests(RuntimeData, TransactionTestCase):
    def change_control(self):
        close_old_connections()
        try:
            claim_conversation(context=self.context, conversation_id=self.conversation.pk)
        finally:
            close_old_connections()

    def run_dispatch(self):
        close_old_connections()
        try:
            dispatch.run(self.context, self.conversation.pk)
        finally:
            close_old_connections()

    def test_takeover_after_connection_before_http_write_blocks_payload(self):
        row = self.request()
        connected, release = Event(), Event()
        wire = Mock()

        def connect(*args):
            self.assertFalse(connection.in_atomic_block)
            connected.set()
            self.assertTrue(release.wait(10))
            return wire

        with (patch.object(transport.GuardedTransport, "send", REAL_SEND),
              patch.object(transport, "check_tool_url"),
              patch.object(transport, "_connected", side_effect=connect),
              patch("chatballs.ai.external_agents.recovery.cancel_due"),
              ThreadPoolExecutor(max_workers=2) as pool):
            dispatching = pool.submit(self.run_dispatch)
            try:
                self.assertTrue(connected.wait(10))
                pool.submit(self.change_control).result(timeout=10)
            finally:
                release.set()
            dispatching.result(timeout=10)
        wire.request.assert_not_called()
        row.refresh_from_db()
        self.assertEqual(row.state, "cancelled")

    def test_takeover_serializes_with_write_but_completes_while_response_is_pending(self):
        row = self.request()
        writing, release_write, waiting, release_response, changing = (Event() for _ in range(5))
        wire = Mock()

        def write(*args, **kwargs):
            self.assertTrue(connection.in_atomic_block)
            self.assertIn(b"Question", kwargs["body"])
            writing.set()
            self.assertTrue(release_write.wait(10))

        def response():
            self.assertFalse(connection.in_atomic_block)
            waiting.set()
            self.assertTrue(release_response.wait(10))
            raise OSError("connection closed")

        def takeover():
            changing.set()
            self.change_control()

        wire.request.side_effect = write
        wire.getresponse.side_effect = response
        with (patch.object(transport.GuardedTransport, "send", REAL_SEND),
              patch.object(transport, "check_tool_url"),
              patch.object(transport, "_connected", return_value=wire),
              patch("chatballs.ai.external_agents.recovery.cancel_due"),
              ThreadPoolExecutor(max_workers=2) as pool):
            dispatching = pool.submit(self.run_dispatch)
            try:
                self.assertTrue(writing.wait(10))
                control = pool.submit(takeover)
                self.assertTrue(changing.wait(10))
                self.assertFalse(control.done())
                release_write.set()
                self.assertTrue(waiting.wait(10))
                control.result(timeout=10)
                self.assertFalse(dispatching.done())
            finally:
                release_write.set()
                release_response.set()
            dispatching.result(timeout=10)
        row.refresh_from_db()
        self.assertEqual(row.state, "cancelled")
