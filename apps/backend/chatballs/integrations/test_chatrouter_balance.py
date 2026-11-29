from unittest.mock import patch

from django.test import TestCase

from chatballs.ai.provider.base import ProviderError
from chatballs.identity.bootstrap import bootstrap_owner
from chatballs.identity.models import Organization
from chatballs.integrations import chatrouter_balance, checks
from chatballs.integrations.models import Integration, IntegrationStatus
from chatballs.testing import TenantAPIClient


class ChatRouterBalanceTests(TestCase):
    def setUp(self):
        bootstrap_owner(email="owner@example.com", password="temporary-password")
        self.organization = Organization.objects.get(slug="demo")
        self.client = TenantAPIClient()
        self.client.login(username="owner@example.com", password="temporary-password")
        self.path = f"/api/v1/organizations/{self.organization.public_id}/integrations/"
        response = self.client.post(self.path, {
            "provider": "CHATROUTER", "name": "ChatRouter", "secret": "unit-test",
            "config": {"defaultModel": "openai/example"},
        }, format="json")
        self.assertEqual(response.status_code, 201)
        self.integration_id = response.json()["integration"]["id"]

    def check_provider(self):
        response = self.client.post(f"{self.path}{self.integration_id}/test/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        return response.json()["integration"]

    def test_stores_available_amount_in_check_and_lists_it_for_display(self):
        with (
            patch.object(checks, "_get", return_value=(200, {"data": []})),
            patch.object(chatrouter_balance, "get_json", return_value={
                "currency": "RUB", "posted_balance": "100.25", "available": "94.749999",
            }) as read,
        ):
            checked = self.check_provider()
        expected = {"amount": "94.749999", "currency": "RUB"}
        self.assertEqual(checked["status"], IntegrationStatus.OK)
        self.assertEqual(checked["balance"], expected)
        listed = next(item for item in self.client.get(self.path).json()["items"] if item["id"] == self.integration_id)
        self.assertEqual(listed["balance"], expected)
        self.assertEqual(read.call_args.kwargs["base_url"], "https://chatrouter.ru/v1")
        self.assertEqual(read.call_args.kwargs["path"], "/balance")
        self.assertEqual(read.call_args.kwargs["api_key"], "unit-test")

    def test_balance_fetch_failure_clears_stale_amount_without_disconnect(self):
        Integration.objects.filter(pk=self.integration_id).update(provider_balance={"amount": "1", "currency": "RUB"})
        with (
            patch.object(checks, "_get", return_value=(200, {"data": []})),
            patch.object(chatrouter_balance, "get_json", side_effect=ProviderError("unavailable")),
        ):
            checked = self.check_provider()
        self.assertEqual(checked["status"], IntegrationStatus.OK)
        self.assertIsNone(checked["balance"])

    def test_ignores_balance_from_key_changed_during_check(self):
        def rotate_key(**_kwargs):
            updated = self.client.patch(f"{self.path}{self.integration_id}/", {"secret": "rotated"}, format="json")
            self.assertEqual(updated.status_code, 200)
            return {"currency": "RUB", "available": "100"}

        with (
            patch.object(checks, "_get", return_value=(200, {"data": []})),
            patch.object(chatrouter_balance, "get_json", side_effect=rotate_key),
        ):
            checked = self.check_provider()
        self.assertEqual(checked["status"], IntegrationStatus.UNCHECKED)
        self.assertIsNone(checked["balance"])
