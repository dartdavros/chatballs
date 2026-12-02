"""Manual staff operations cannot run through saved automation contracts."""

from dataclasses import replace
from unittest.mock import patch

from chatballs.conversations.comment_test_base import CommentTransactionTestBase
from chatballs.conversations.models import Conversation
from chatballs.integrations.action_catalog.registry import action_schemas, native_action
from chatballs.integrations.action_catalog.testing import execute_action
from chatballs.integrations.adapters.contracts import Effect
from chatballs.integrations.execution.launch import launch
from chatballs.integrations.execution.permissions import ExecutionDenied
from chatballs.integrations.execution.runner import run_one
from chatballs.integrations.scenario_state.definitions import ScenarioDefinition
from chatballs.integrations.scenario_state.native_receipts import NativeEffectReceipt
from chatballs.integrations.scenarios.definition import empty_definition
from chatballs.integrations.scenarios.synchronization_native import apply, record
from chatballs.tenancy.database import tenant_atomic


class ManualOnlyTests(CommentTransactionTestBase):
    def test_employee_directory_is_read_only(self):
        keys = {action.key for action in action_schemas()}
        self.assertEqual({key for key in keys if key.startswith("employees.")},
            {"employees.get", "employees.detail.get", "employees.avatar.get"})
        self.assertTrue(keys.isdisjoint({"conversations.detail.delete", "settings.demo.post", "settings.demo.delete"}))
        run, output = execute_action(self.context, "employees.detail.get", {"user_id": self.author.pk})
        self.assertEqual(run.state, "completed")
        self.assertEqual(output["employee"]["id"], self.author.pk)

    def test_saved_scenario_and_previously_confirmed_step_cannot_delete_dialog(self):
        key = "conversations.detail.delete"
        document = empty_definition()
        document["steps"] = [{"id": "remove", "kind": "action", "connection": "chatballs",
            "target": f"chatballs:{key}", "inputs": {
                "conversation_id": {"source": "constant", "value": str(self.conversation.pk)}}}]
        with tenant_atomic(self.context):
            scenario = ScenarioDefinition(organization=self.organization, name="Historical", enabled=True)
            scenario.definition = document
            scenario.save()
        args = dict(tenant=self.context, scenario_id=scenario.public_id, parameters={},
            conversation_id=self.conversation.pk, trigger_key="original")
        # Recreate the launch-time metadata only. The worker uses the live registry.
        read = native_action("conversations.detail.get")
        old = replace(read.operation, key=key, effect=Effect.DELETE)
        with patch("chatballs.integrations.execution.actions.native_operation",
                   return_value=(old, read.contract_version)):
            preview, _ = launch(**args, preview=True)
            queued, _ = launch(**args, confirmation=preview["confirmation"])
        with self.assertRaisesMessage(ExecutionDenied, "operation_unavailable"):
            launch(**{**args, "trigger_key": "new"})
        run_one(self.context, queued.public_id)
        with tenant_atomic(self.context):
            queued.refresh_from_db()
            self.assertEqual(queued.state, "failed")
            self.assertEqual(queued.steps.get().error_code, "operation_unavailable")
            self.assertFalse(NativeEffectReceipt.objects.filter(step__run=queued).exists())
            self.assertTrue(Conversation.objects.filter(pk=self.conversation.pk).exists())

    def test_saved_synchronization_cannot_apply_remote_deletion(self):
        link = {"internal_kind": "conversation", "internal_id": self.conversation.pk}
        with tenant_atomic(self.context):
            snapshot = record(self.context, link)
            with self.assertRaisesMessage(ExecutionDenied, "permission"):
                apply(self.context, link, snapshot["version"], {}, delete=True)
            self.assertTrue(Conversation.objects.filter(pk=self.conversation.pk).exists())
