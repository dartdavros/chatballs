"""External conversation waiting state follows FIFO before and after takeover."""

from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from chatballs.ai.external_agents.runtime_testing import RuntimeData
from chatballs.ai.external_agents.ui_projection import conversation_status
from chatballs.conversations.control_services import claim_conversation
from chatballs.tenancy.database import tenant_atomic


class WaitingFifoTests(RuntimeData, TestCase):
    def waiting(self, now):
        with tenant_atomic(self.context), patch("chatballs.ai.external_agents.ui_projection.timezone.now", return_value=now):
            return conversation_status(self.conversation)["waiting"]

    def test_active_head_survives_enqueue_and_waiting_follows_fifo(self):
        self.bind(self.connection.pk, processingMode="long")
        first = self.request()
        self.assertEqual(self.claim().request_id, str(first.public_id))
        self.assertEqual(self.waiting(timezone.now()), "ordinary")
        second = self.request("Queued")
        self.assertEqual(self.waiting(timezone.now()), "ordinary")
        self.assertEqual(self.waiting(first.created_at + timedelta(seconds=121)), "long")
        self.accept(first, self.result(first))
        self.assertIsNone(self.waiting(timezone.now()))
        self.deliver()
        self.assertEqual(self.claim().request_id, str(second.public_id))
        self.assertEqual(self.waiting(timezone.now()), "ordinary")
        self.accept(second, self.result(second))
        self.deliver()
        self.assertIsNone(self.waiting(timezone.now()))

        self.request("Before takeover")
        self.claim()
        self.request("Still queued")
        claim_conversation(context=self.context, conversation_id=self.conversation.pk)
        self.assertIsNone(self.waiting(timezone.now()))
