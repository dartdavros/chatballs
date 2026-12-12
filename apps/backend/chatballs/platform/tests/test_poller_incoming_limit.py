"""Опрос внешних каналов: при исчерпании лимита новых обращений отправитель
получает уведомление, что обращение не принято (см. Chatballs-Cloud-Tariffs →
«Пилот»). В одной пачке каждый отправитель получает одно уведомление.
"""

from unittest.mock import patch

from django.test import override_settings

from chatballs.conversations.models import Conversation
from chatballs.conversations.poller import _ingest_polled, poll_all_messengers
from chatballs.conversations.transports.base import InboundMessage
from chatballs.i18n import customer_language, t
from chatballs.integrations.services import IntegrationInput, create_integration
from chatballs.platform.usage_model import InboundUsage
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic

from .test_organization_terms import TermsTestBase


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class PollerIncomingLimitTests(TermsTestBase):
    def test_replaying_rejected_event_after_upgrade_only_accepts_new_events(self):
        self.snapshot["limits"]["incoming"] = 0
        self.assertEqual(self.deliver().status_code, 200)
        context = TenantContext.for_membership(self.second_membership)
        with tenant_atomic(context):
            integration = create_integration(
                context=context, data=IntegrationInput(provider="TELEGRAM", name="Channel"),
            )
            rejected = InboundMessage("1", "sender", "sender", "Question", "Customer")
            self.assertIsNone(_ingest_polled(integration, rejected))

        # A later failure in the batch kept the provider cursor at the first event.
        self.snapshot["limits"]["hard_incoming_limit"] = False
        self.assertEqual(self.deliver(2).status_code, 200)
        with tenant_atomic(context):
            self.assertIs(_ingest_polled(integration, rejected), False)
            self.assertFalse(Conversation.objects.filter(organization=self.second).exists())
            self.assertFalse(InboundUsage.objects.filter(organization=self.second).exists())
            fresh = InboundMessage("2", "sender", "sender", "Question", "Customer")
            self.assertTrue(_ingest_polled(integration, fresh))
            self.assertEqual(InboundUsage.objects.filter(organization=self.second).count(), 1)

    def test_rejected_messages_notify_the_sender_once(self):
        self.snapshot["limits"]["incoming"] = 0
        self.assertEqual(self.deliver().status_code, 200)
        context = TenantContext.for_membership(self.second_membership)
        with tenant_atomic(context):
            create_integration(
                context=context,
                data=IntegrationInput(provider="TELEGRAM", name="Channel", secret="token"),
            )
        messages = tuple(
            InboundMessage(str(index), sender, sender, "Question", "Customer")
            for index, sender in enumerate(("0", "1", "0"))
        )
        sent = []

        def capture(integration, *, chat_id, user_id, text):
            sent.append((chat_id, text))
            return True

        with patch("chatballs.conversations.transports.poll", return_value=(messages, "marker")), \
                patch("chatballs.conversations.transports.send_reply", side_effect=capture):
            self.assertEqual(poll_all_messengers(context), 0)

        expected = t("conversations.incoming_limit_notice", language=customer_language(self.second))
        self.assertEqual(sent, [("0", expected), ("1", expected)])
        self.assertEqual(Conversation.objects.filter(organization=self.second).count(), 0)
