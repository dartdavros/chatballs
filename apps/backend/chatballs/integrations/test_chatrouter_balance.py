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
        self.balance_path = f"{self.path}{self.integration_id}/balance/"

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

    def test_reads_fresh_balance_without_running_or_recording_a_connection_check(self):
        saved = {"amount": "100", "currency": "RUB"}
        Integration.objects.filter(pk=self.integration_id).update(provider_balance=saved)
        before = Integration.objects.get(pk=self.integration_id)

        with (
            patch.object(checks, "check_custom") as check,
            patch.object(chatrouter_balance, "get_json", side_effect=[
                {"currency": "RUB", "available": "94.75"},
                {"currency": "RUB", "available": "0"},
                ProviderError("unavailable"),
            ]) as read,
        ):
            for expected in ({"amount": "94.75", "currency": "RUB"}, {"amount": "0", "currency": "RUB"}, None):
                with self.subTest(expected=expected):
                    response = self.client.get(self.balance_path)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response["Cache-Control"], "no-store")
                    self.assertEqual(response.json(), {"balance": expected})

        check.assert_not_called()
        self.assertEqual(read.call_count, 3)
        self.assertEqual(read.call_args.kwargs["path"], "/balance")
        after = Integration.objects.get(pk=self.integration_id)
        self.assertEqual(after.status, before.status)
        self.assertEqual(after.last_checked_at, before.last_checked_at)
        self.assertEqual(after.runtime_revision, before.runtime_revision)
        self.assertEqual(after.updated_at, before.updated_at)
        self.assertEqual(after.provider_balance, saved)

    def test_ignores_live_balance_from_key_changed_during_request(self):
        def rotate_key(**_kwargs):
            updated = self.client.patch(f"{self.path}{self.integration_id}/", {"secret": "rotated"}, format="json")
            self.assertEqual(updated.status_code, 200)
            return {"currency": "RUB", "available": "100"}

        with patch.object(chatrouter_balance, "get_json", side_effect=rotate_key):
            response = self.client.get(self.balance_path)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"balance": None})

    def test_does_not_fetch_balance_for_another_provider(self):
        Integration.objects.filter(pk=self.integration_id).update(provider="OPENROUTER")
        with patch.object(chatrouter_balance, "get_json") as read:
            response = self.client.get(self.balance_path)
        self.assertEqual(response.status_code, 404)
        read.assert_not_called()
