from django.core.exceptions import ValidationError
from django.db import connection
from django.test import override_settings

from chatballs.conversations import transports
from chatballs.integrations.models import Integration, IntegrationKind
from chatballs.integrations.services import IntegrationInput, create_integration, update_integration
from chatballs.platform.tests.test_organization_terms import TermsTestBase
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class ConnectionTransitionTests(TermsTestBase):
    def create(self, name, provider="TELEGRAM", **kwargs):
        return Integration.objects.create(organization=self.second, kind=IntegrationKind.MESSENGER,
                                          provider=provider, name=name, **kwargs)

    def deliver_as_platform(self, version):
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL ROLE chatballs_runtime_platform")
        try:
            response = self.deliver(version)
            self.assertEqual(response.status_code, 200, response.content)
        finally:
            with connection.cursor() as cursor:
                cursor.execute("RESET ROLE")

    def active_state(self, *rows):
        return list(Integration.objects.filter(pk__in=[row.pk for row in rows]).order_by("pk")
                    .values_list("is_active", "suspended_by_subscription"))

    def test_only_active_customer_entry_points_offer_calls_and_disabled_widgets_free_capacity(self):
        from chatballs.integrations.communication_settings import (
            read_communication,
            update_communication,
        )

        self.deliver_as_platform(1)
        context = TenantContext.for_membership(self.second_membership)
        self.create("Alerts", config={"purpose": "notifications"})
        self.create("Support", provider="EMAIL")
        self.create("Disabled", provider="WEB", is_active=False)
        widget = create_integration(context=context, data=IntegrationInput(
            provider="WEB", name="Live", config={"allowedOrigins": ["example.test"]},
        ))
        matrix = read_communication(context)
        self.assertEqual(matrix["groups"], [])
        item, = matrix["items"]
        self.assertEqual(item["id"], widget.pk)
        self.assertEqual(item["agentName"], "")
        queue = {"groupIds": [], "ringSeconds": 25, "waitSeconds": 90}
        result = update_communication(context, {"items": [{"id": widget.pk, "callQueue": queue}]})
        self.assertEqual(result["items"][0]["callQueue"], queue)

    def test_retains_chosen_bot_and_single_email_without_touching_settings(self):
        a = self.create("Nord", config={"custom": "keep"}, poll_lease_owner="pending")
        b = self.create("Support")
        c = self.create("Orders")
        mail = self.create("Inbox", provider="EMAIL")
        disabled = self.create("Disabled by customer", is_active=False)
        notifications = self.create("Service alerts", config={"purpose": "notifications"})
        self.snapshot["limits"]["connections_per_type"] = None
        self.deliver_as_platform(1)
        self.assertEqual(self.active_state(a, b, c, mail), [(True, False)] * 4)

        self.snapshot["limits"]["connections_per_type"] = 1
        self.snapshot["selected"]["integrations"] = [b.pk]
        self.deliver_as_platform(2)
        self.assertEqual(self.active_state(a, b, c, mail, disabled, notifications), [
            (False, True), (True, False), (False, True), (True, False), (False, False), (True, False),
        ])
        a.refresh_from_db()
        self.assertEqual(a.config, {"custom": "keep"})
        self.assertEqual(a.poll_lease_owner, "")
        with tenant_atomic(self.second.pk):
            self.assertFalse(transports.send_reply(c, chat_id="", user_id="", text="Blocked"))

        self.snapshot["period"] = {"start": "2027-01-01T00:00:00Z", "end": "2027-02-01T00:00:00Z"}
        self.deliver_as_platform(3)
        self.assertEqual(self.active_state(a, b, c, mail), [(False, True), (True, False), (False, True), (True, False)])

        self.snapshot["limits"]["connections_per_type"] = None
        self.snapshot["selected"]["integrations"] = None
        self.deliver_as_platform(4)
        self.assertEqual(self.active_state(a, b, c, mail, disabled), [(True, False)] * 4 + [(False, False)])

    def test_reactivation_after_downgrade_respects_provider_capacity(self):
        context = TenantContext.for_membership(self.second_membership)
        self.snapshot["limits"]["connections_per_type"] = None
        self.deliver_as_platform(1)
        data = IntegrationInput(provider="TELEGRAM", name="First")
        first = create_integration(context=context, data=data)
        other = create_integration(context=context, data=IntegrationInput(
            provider="TELEGRAM", name="Other", is_active=False,
        ))
        self.snapshot["limits"]["connections_per_type"] = 1
        self.snapshot["selected"]["integrations"] = []
        self.deliver_as_platform(2)
        enable = IntegrationInput(provider="TELEGRAM", name="Other", is_active=True)
        with self.assertRaises(ValidationError):
            update_integration(context=context, integration=other, data=enable)
        self.assertEqual(self.active_state(first, other), [(True, False), (False, False)])
        self.snapshot["limits"]["connections_per_type"] = None
        self.snapshot["selected"]["integrations"] = None
        self.deliver_as_platform(3)
        update_integration(context=context, integration=other, data=enable)
        self.assertEqual(self.active_state(first, other), [(True, False), (True, False)])

    def test_missing_choice_pauses_only_over_limit_types(self):
        a, b = self.create("North"), self.create("South")
        mail = self.create("Sales", provider="EMAIL")
        self.deliver_as_platform(1)
        self.assertEqual(self.active_state(a, b, mail), [(False, True), (False, True), (True, False)])

        self.snapshot["selected"]["integrations"] = []
        self.deliver_as_platform(2)
        self.assertEqual(self.active_state(a, b, mail), [(False, True), (False, True), (True, False)])

        self.snapshot["selected"]["integrations"] = [b.pk]
        self.deliver_as_platform(3)
        self.deliver_as_platform(3)
        self.assertEqual(self.active_state(a, b, mail), [(False, True), (True, False), (True, False)])
