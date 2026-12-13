from chatballs.calls.models import TERMINAL_CALL_STATUSES, CallSession
from chatballs.conversations.models import LifecycleState, Message, MessageAuthor
from chatballs.integrations import management
from chatballs.integrations.models import Integration
from chatballs.webchat.models import WebChatWidget, WebSession
from chatballs.webchat.test_widget_handoff import WidgetHandoffBase


class WidgetRemovalTests(WidgetHandoffBase):
    def test_removal_closes_dialog_preserving_history_and_releases_name(self):
        _, context = self.receiving_operator()
        token = self.session_token()
        url = "/api/v1/webchat/messages/"
        self.assertEqual(self.post(url, token, text="Original").status_code, 201)
        message = Message.objects.get(author_type=MessageAuthor.CONTACT, text="Original")
        call = self.post("/api/v1/webchat/call/request/", token, kind="AUDIO")
        self.assertEqual(call.status_code, 200, call.data)
        row = self.widget.integration
        management.delete(context, row.pk)
        message.refresh_from_db()
        self.assertIn(CallSession.objects.get(pk=call.data["call"]["callId"]).status, TERMINAL_CALL_STATUSES)
        self.assertEqual(message.conversation.lifecycle, LifecycleState.CLOSED)
        self.assertEqual(message.conversation.connection.name, row.name)
        self.assertIsNone(message.conversation.waiting_since)
        self.assertFalse(Integration.objects.filter(pk=row.pk).exists())
        self.assertFalse(WebChatWidget.objects.filter(pk=self.widget.pk).exists())
        self.assertFalse(WebSession.objects.filter(connection=row).exists())
        self.assertIn(self.post(url, token, text="Late").status_code, (401, 403, 404))
        new = management.create(context, {"provider": "WEB", "name": row.name})
        self.assertNotEqual(new["integration"]["id"], row.pk)

    def test_field_patch_preserves_origins_and_removes_deleted_form_fields(self):
        _, context = self.receiving_operator()
        key = self.widget.integration_id

        def patch(**config):
            return management.update(context, key, {"config": config})["integration"]["config"]

        patch(allowedOrigins=["example.test"], title="Help", greeting="Hello")
        field = {"key": "city", "label": "City", "type": "string", "aiAccess": "hidden", "order": 0}
        saved = patch(fields=[field])
        self.assertEqual(saved["allowedOrigins"], ["example.test"])
        row = Integration.objects.get(pk=key)
        self.assertEqual(row.config["title"], "Help")
        saved = patch(preChat={"enabled": True, "fields": [{"key": "city", "required": True}]})
        self.assertEqual(saved["fields"][0]["key"], "city")
        saved = patch(fields=[])
        self.assertEqual(saved["preChat"]["fields"], [])
        row.refresh_from_db()
        self.assertEqual(row.config["greeting"], "Hello")
