from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from django.db import transaction
from django.utils import translation
from rest_framework.test import APIClient

from chatballs.channels.models import Channel
from chatballs.conversations.ingest import ingest_inbound
from chatballs.conversations.models import Contact, Conversation
from chatballs.conversations.transports.base import InboundMessage
from chatballs.identity.models import EmployeeRole, HumanUser, OrganizationMembership
from chatballs.integrations.services import IntegrationInput, create_integration
from chatballs.notifications.models import Notification, NotificationType
from chatballs.notifications.profile_services import notifications
from chatballs.notifications.recipients import recipient_user_ids
from chatballs.platform.usage_model import InboundUsage
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic
from chatballs.webchat.testing import create_web_widget

from .test_organization_terms import TermsTestBase

NOW = datetime(2026, 12, 12, tzinfo=UTC)


class PilotWarningTests(TermsTestBase):
    def setUp(self):
        super().setUp()
        self.addCleanup(translation.deactivate)
        translation.activate("ru")
        self.context = TenantContext.for_membership(self.second_membership)
        self.admin = self._membership("admin", EmployeeRole.ADMIN)
        self.operator = self._membership("operator", EmployeeRole.EMPLOYEE)
        self.warnings = Notification.objects.filter(type=NotificationType.MONTHLY_INCOMING_LIMIT)
        self.assertEqual(self.deliver().status_code, 200)
        self.channel = create_integration(
            context=self.context, data=IntegrationInput(provider="TELEGRAM", name="Channel")
        )

    def _membership(self, local_part, role):
        user = HumanUser.objects.create_user(email=f"{local_part}@pilot-warning.test")
        return OrganizationMembership.objects.create(organization=self.second, user=user, role=role)

    def _previously_accepted(self, first, last):
        contacts = Contact.objects.bulk_create([
            Contact(organization=self.second, name=f"Previous contact {i}") for i in range(first, last + 1)
        ])
        conversations = Conversation.objects.bulk_create([
            Conversation(organization=self.second, channel=self.channel.channel, contact=contact)
            for contact in contacts
        ])
        InboundUsage.objects.bulk_create([
            InboundUsage(organization=self.second, conversation_id=conversation.pk,
                         received_at=NOW - timedelta(days=1), terms_version=1)
            for conversation in conversations
        ])

    def _incoming(self, user_id, event_id):
        ingest_inbound(self.channel, InboundMessage(event_id, user_id, user_id, "Question", "Visitor"))

    @patch("chatballs.platform.usage.timezone.now", return_value=NOW)
    def test_warning_is_atomic_and_visible_only_to_current_managers(self, _now):
        admin_context = TenantContext.for_membership(self.admin)
        operator_context = TenantContext.for_membership(self.operator)
        with tenant_atomic(self.context):
            self._previously_accepted(1, 239)
            self.assertIsNone(notifications(self.context)["pilotWarning"])
            with self.assertRaises(RuntimeError), transaction.atomic():
                self._incoming("rollback", "rollback")
                raise RuntimeError("roll back inbound")
            self.assertFalse(self.warnings.exists())

            self._incoming("threshold", "first")
            self._incoming("threshold", "first")
            self._incoming("threshold", "follow-up")
            self._incoming("next", "next")
            warning = self.warnings.get()
            self.assertCountEqual(
                recipient_user_ids(warning), [self.context.actor_user.pk, self.admin.user_id]
            )
            owner_feed = notifications(self.context)
            self.assertEqual(owner_feed["pilotWarning"]["text"], "Принято 241 из 300. Лимит обновится 1 января 2027 года.")
            warning_item = next(item for item in owner_feed["items"] if item["id"] == warning.pk)
            self.assertEqual(warning_item["title"], "Осталось 60 новых обращений.")
            self.assertEqual(notifications(admin_context)["pilotWarning"]["id"], warning.pk)
            self.assertIsNone(notifications(operator_context)["pilotWarning"])
            self.assertNotIn(warning.pk, [item["id"] for item in notifications(operator_context)["items"]])

            self.admin.role = EmployeeRole.EMPLOYEE
            self.admin.save(update_fields=["role"])
            self.assertIsNone(notifications(TenantContext.for_membership(self.admin))["pilotWarning"])
            self.assertEqual(recipient_user_ids(warning), [self.context.actor_user.pk])

    @patch("chatballs.platform.usage.timezone.now", return_value=NOW)
    def test_accepts_300th_and_existing_dialog_only_until_period_restart(self, clock):
        widget = create_web_widget(
            Channel.objects.create(organization=self.second, code="pilot-web", name="Website")
        )
        client = APIClient()
        messages_url = "/api/v1/webchat/messages/"
        config_url = "/api/v1/webchat/config/"

        def widget_session():
            response = client.post("/api/v1/webchat/session/", {"widgetKey": widget.public_key}, format="json")
            self.assertEqual(response.status_code, 201)
            return {"HTTP_AUTHORIZATION": "Bearer " + response.data["token"]}

        with tenant_atomic(self.context):
            self._previously_accepted(1, 239)
            self._incoming("threshold", "threshold")
            self._previously_accepted(241, 299)
            existing = widget_session()
            new = widget_session()
            self.assertIsNone(client.get(config_url, {"widgetKey": widget.public_key}).data["incomingUnavailableReason"])
            self.assertEqual(client.post(messages_url, {"text": "300th"}, format="json", **existing).status_code, 201)
            config = client.get(config_url, {"widgetKey": widget.public_key})
            self.assertEqual(config.data["incomingUnavailableReason"], "incoming_limit")
            self.assertEqual(client.get(messages_url, **new).data["incomingUnavailableReason"], "incoming_limit")
            self.assertTrue(client.get(messages_url, **existing).data["incomingAvailable"])
            self.assertEqual(client.post(messages_url, {"text": "301st"}, format="json", **new).status_code, 409)
            self.assertEqual(client.post(messages_url, {"text": "Follow-up"}, format="json", **existing).status_code, 201)
            self.assertEqual(InboundUsage.objects.count(), 300)
            self.assertIsNone(notifications(self.context)["pilotWarning"])

            clock.return_value = datetime(2027, 1, 1, tzinfo=UTC)
            self.assertTrue(client.get(messages_url, **new).data["incomingAvailable"])
            self.assertEqual(client.post(messages_url, {"text": "After reset"}, format="json", **new).status_code, 201)
            self.assertEqual(InboundUsage.objects.count(), 301)
            self.assertEqual(self.warnings.count(), 1)
            self.assertIsNone(notifications(self.context)["pilotWarning"])
