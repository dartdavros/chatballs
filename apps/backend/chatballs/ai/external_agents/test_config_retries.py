"""Initial setup retries and conservative projection of existing duplicates."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from django.db import close_old_connections
from django.test import TransactionTestCase

from chatballs.ai.external_agents.config_models import ExternalAgentBinding, ExternalAgentConnection
from chatballs.ai.external_agents.receipt_models import ExternalAgentTombstone
from chatballs.ai.external_agents.testing import ConfigurationCase, ConfigurationData
from chatballs.integrations.models import Integration, ServiceConnectionSettings
from chatballs.testing import TenantAPIClient

SETUP = {"name": "Executor", "baseUrl": "https://executor.example.invalid/v1", "outboundKey": "outbound-test-secret"}


class SetupRetryTests(ConfigurationData, TransactionTestCase):
    def test_two_tabs_and_retry_keep_connection_and_first_key(self):
        self.enable()
        barrier = Barrier(2)

        def setup():
            close_old_connections()
            try:
                client = TenantAPIClient()
                client.force_authenticate(self.user)
                barrier.wait(timeout=10)
                response = client.post(self.url + "connections/", SETUP, format="json")
                self.assertEqual(response.status_code, 201, response.content)
                identifier = response.json()["connection"]["id"]
                key = client.post(self.url + f"connections/{identifier}/key/", {"onlyIfMissing": True}, format="json")
                self.assertEqual(key.status_code, 200, key.content)
                return identifier, key.json()
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            first, second = [future.result(timeout=30) for future in [pool.submit(setup), pool.submit(setup)]]
        self.assertEqual(first[0], second[0])
        self.assertEqual(sum("incomingKey" in entry[1] for entry in (first, second)), 1)
        self.assertEqual(first[1]["connection"]["revision"], second[1]["connection"]["revision"])
        for _ in range(2):
            check = self.client.post(self.url + f"connections/{first[0]}/check/", {}, format="json")
            self.assertEqual(check.status_code, 200, check.content)
        retry = self.client.post(self.url + "connections/", SETUP, format="json")
        self.assertEqual(retry.json()["connection"]["id"], first[0])
        self.assertEqual(ExternalAgentConnection.objects.count(), 1)
        self.assertEqual(ServiceConnectionSettings.objects.filter(adapter_key="external_agent_v1").count(), 1)


class ExistingDuplicatesTests(ConfigurationCase):
    def test_server_readiness_requires_incoming_key_even_after_successful_check(self):
        from chatballs.ai.external_agents.config_bindings import select_execution
        from chatballs.ai.external_agents.readiness import ready

        identifier = self.connect()["connection"]["id"]
        self.bind(identifier)
        agent = select_execution(self.context, self.agent.pk, "external")
        self.organization.refresh_from_db()
        self.assertTrue(ready(agent, self.organization))
        self.assertEqual(self.client.delete(self.url + f"connections/{identifier}/key/").status_code, 204)
        self.assertEqual(self.client.post(self.url + f"connections/{identifier}/check/", {}, format="json").status_code, 200)
        saved = self.client.get(self.url).json()["connections"][0]
        self.assertTrue(saved["compatible"])
        self.assertFalse(saved["keyConfigured"])
        agent.refresh_from_db()
        self.assertFalse(ready(agent, self.organization))

    def test_unbound_duplicate_is_hidden_and_ambiguous_records_are_preserved(self):
        identifier = self.connect()["connection"]["id"]
        self.bind(identifier)
        primary = ExternalAgentConnection.objects.get(pk=identifier)
        settings = primary.integration.service_settings
        integration = Integration.objects.create(organization=self.organization, name="Second tab",
            kind="SERVICE", provider="ADAPTER", status="UNCHECKED")
        ServiceConnectionSettings.objects.create(integration=integration, adapter_key=settings.adapter_key,
            adapter_version=settings.adapter_version, auth_method=settings.auth_method,
            settings={"base_url": "https://EXECUTOR.example.invalid:443/v1/"}, credentials=settings.credentials)
        duplicate = ExternalAgentConnection.objects.create(integration=integration, deduplication_key="x" * 48)
        key = primary.inbound_key_hash
        self.assertEqual([row["id"] for row in self.client.get(self.url).json()["connections"]], [identifier])
        self.assertEqual(ExternalAgentConnection.objects.count(), 2)
        primary.refresh_from_db()
        self.assertEqual(primary.inbound_key_hash, key)
        self.assertEqual(ExternalAgentBinding.objects.get().connection_id, identifier)

        ExternalAgentTombstone.objects.create(connection=duplicate, request_id=uuid4(), trigger_digest="digest")
        with self.assertLogs("chatballs.ai.external_agents.config_duplicates", "WARNING") as logged:
            rows = self.client.get(self.url).json()["connections"]
        self.assertEqual([row["id"] for row in rows], [identifier, duplicate.pk])
        self.assertEqual(logged.records[0].connection_ids, [identifier, duplicate.pk])
        self.assertEqual(ExternalAgentBinding.objects.get().connection_id, identifier)
