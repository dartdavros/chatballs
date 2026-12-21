"""The Telegram sender travels outside model-supplied action arguments."""

import json
from unittest.mock import patch

from django.test import SimpleTestCase

from chatballs.integrations.adapters.legacy import bridge_descriptor
from chatballs.integrations.execution.ai_bridge import plan_actions
from chatballs.integrations.execution.runner import run_one
from chatballs.integrations.execution.test_ai_bridge import AgentExecutionCase
from chatballs.integrations.http_tool import (
    ClientData,
    ToolArgumentsRejected,
    bound_arguments,
    build_request,
)
from chatballs.integrations.models import (
    Integration,
    IntegrationKind,
    IntegrationProvider,
    IntegrationStatus,
)
from chatballs.integrations.scenario_state.agent_grants import AgentActionGrant
from chatballs.integrations.scenario_state.runs import ScenarioRun
from chatballs.integrations.telegram_sender import TELEGRAM_SENDER_HEADER
from chatballs.integrations.tool_client import ToolResponse
from chatballs.tenancy.database import tenant_atomic

CONFIG = {
    "url": "https://orders.example.test/support/email/submit/",
    "method": "POST",
    "tool_name": "save_order_account_email",
    "description": "Record an email for the current customer's order.",
    "headers": [{"name": "x_chatballs_telegram_sender", "value": "999", "secret": False}],
    "parameters": [
        {
            "name": "email",
            "location": "body",
            "required": True,
            "type": "string",
            "source": {"type": "ai"},
        },
    ],
}


class TelegramSenderHttpTests(SimpleTestCase):
    def test_model_and_static_header_cannot_supply_the_sender(self):
        tool = Integration(config=CONFIG)
        self.assertIsNone(bound_arguments(CONFIG, ClientData()))
        with self.assertRaises(ToolArgumentsRejected):
            build_request(tool, {"email": "user@example.test", TELEGRAM_SENDER_HEADER: "999"}, {})

        bound = bound_arguments(CONFIG, ClientData(telegram_sender_id="123"))
        request = build_request(
            tool,
            {"email": "user@example.test", TELEGRAM_SENDER_HEADER: "999", "telegram_id": "999"},
            bound,
        )
        self.assertEqual(request.headers[TELEGRAM_SENDER_HEADER], "123")
        self.assertNotIn("x_chatballs_telegram_sender", request.headers)
        self.assertEqual(json.loads(request.body), {"email": "user@example.test"})


class TelegramSenderActionTests(AgentExecutionCase):
    def test_private_sender_is_bound_through_the_write_action_runner(self):
        with tenant_atomic(self.tenant):
            self.grant.delete()
            messenger = Integration.objects.create(
                organization=self.organization,
                name="Support",
                kind=IntegrationKind.MESSENGER,
                provider=IntegrationProvider.TELEGRAM,
                channel=self.channel,
            )
            self.conversation.connection = messenger
            self.conversation.external_chat_id = "123"
            self.conversation.save(update_fields=["connection", "external_chat_id"])
            integration = Integration.objects.create(
                organization=self.organization,
                name="Orders",
                config=CONFIG,
                kind=IntegrationKind.EXTERNAL_SERVER,
                provider=IntegrationProvider.HTTP,
                status=IntegrationStatus.OK,
            )
            (operation,) = bridge_descriptor(integration).operations
            AgentActionGrant.objects.create(
                agent=self.agent,
                integration=integration,
                operation_key=operation.key,
                mode="self",
            )
            with patch(
                "chatballs.integrations.execution.ai_bridge.cached_tool_support", return_value=True
            ):
                self.assertEqual(plan_actions(self.agent, self.conversation), [])
                self.assertEqual(
                    plan_actions(self.agent, self.conversation, telegram_sender_id="999"), []
                )
                action, _ = plan_actions(self.agent, self.conversation, telegram_sender_id="123")
        self.assertEqual(set(action.spec.parameters["properties"]), {"email"})

        result = json.loads(action.execute({"email": "user@example.test"}, "call"))
        with tenant_atomic(self.tenant):
            run = ScenarioRun.objects.get(public_id=result["runId"])
        with patch(
            "chatballs.integrations.http_tool.fetch",
            return_value=ToolResponse(
                status=200,
                content_type="application/json",
                url=CONFIG["url"],
                body=b'{"status":"email_received"}',
            ),
        ) as fetch:
            run_one(self.tenant, run.public_id)
        self.assertEqual(self.state(run), "completed")
        self.assertEqual(fetch.call_args.kwargs["headers"][TELEGRAM_SENDER_HEADER], "123")
        self.assertEqual(json.loads(fetch.call_args.kwargs["body"]), {"email": "user@example.test"})
        self.assertTrue(fetch.call_args.kwargs["same_origin_only"])
