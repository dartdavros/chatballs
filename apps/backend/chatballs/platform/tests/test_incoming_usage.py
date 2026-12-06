from django.db import transaction
from django.test import override_settings
from rest_framework.test import APIClient

from chatballs.conversations.ingest import ingest_inbound
from chatballs.conversations.models import Conversation, Message
from chatballs.conversations.transports.base import InboundMessage
from chatballs.integrations.services import IntegrationInput, create_integration
from chatballs.platform.testing import create_platform_operator
from chatballs.platform.usage import IncomingUnavailable, incoming_available
from chatballs.platform.usage_model import InboundUsage
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic

from .test_organization_terms import TermsTestBase


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class IncomingUsageTests(TermsTestBase):
    def test_only_first_accepted_inbound_consumes_capacity(self):
        self.snapshot["limits"]["incoming"] = 1
        self.assertEqual(self.deliver().status_code, 200)
        context = TenantContext.for_membership(self.second_membership)
        with tenant_atomic(context):
            integration = create_integration(context=context, data=IntegrationInput(provider="TELEGRAM", name="Channel"))
            def incoming(user_id, event):
                ingest_inbound(integration, InboundMessage(event, user_id, user_id, "Message", "Customer"))

            with self.assertRaises(RuntimeError), transaction.atomic():
                incoming("one", "rolled-back")
                raise RuntimeError("rollback")
            self.assertEqual(InboundUsage.objects.count(), 0)
            incoming("one", "first")
            incoming("one", "first")
            incoming("one", "follow-up")
            self.assertEqual(InboundUsage.objects.count(), 1)
            self.assertFalse(incoming_available(self.second.pk, None))
            self.assertTrue(incoming_available(self.second.pk, Conversation.objects.get(organization=self.second)))
            with self.assertRaises(IncomingUnavailable):
                incoming("two", "blocked")
            self.assertEqual(Conversation.objects.filter(organization=self.second).count(), 1)
            self.assertEqual(Message.objects.filter(author_type="CONTACT").count(), 2)
            self.snapshot["limits"]["hard_incoming_limit"] = False
            self.assertEqual(self.deliver(2).status_code, 200)
            incoming("two", "accepted")
            self.assertEqual(InboundUsage.objects.count(), 2)

        _, token = create_platform_operator(capabilities=["platform.organizations.read_usage"])
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        with override_settings(ROOT_URLCONF="chatballs_backend.urls_platform"):
            url = self.url.replace("/terms", "/usage")
            first = client.get(url).data
            self.assertEqual(len(first["events"]), 2)
            self.assertEqual(set(first["events"][0]), {"id", "event_id", "received_at", "terms_version"})
            self.assertEqual(client.get(url, {"after": first["next"]}).data["events"], [])
