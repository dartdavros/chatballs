"""Exercise public WEB multipart and supported native provider ingress."""

import json
from hashlib import sha256
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

from chatballs.ai.external_agents import dispatch
from chatballs.ai.external_agents.config_bindings import select_execution
from chatballs.ai.external_agents.request_models import ExternalAgentRequest
from chatballs.ai.external_agents.runtime_testing import RuntimeData
from chatballs.ai.external_agents.state import finish
from chatballs.conversations.ingest import ingest_inbound
from chatballs.conversations.models import Conversation
from chatballs.conversations.transports.base import InboundFile, InboundMessage
from chatballs.integrations.models import Integration
from chatballs.tenancy.database import tenant_atomic
from chatballs.webchat.consent import current_version
from chatballs.webchat.testing import create_web_widget

IMAGE = ("photo.png", "image/png", b"\x89PNG\r\n\x1a\nimage")
DOCUMENT = ("document.txt", "text/plain", b"document")


class IngressAttachmentTests(RuntimeData, TestCase):
    def setUp(self):
        super().setUp()
        self.enterContext(patch("chatballs.conversations.transports.download_avatar", return_value=None))

    def web_session(self):
        widget = create_web_widget(self.channel)
        widget.consent_config = {"consent_text": "<p>External execution</p>", "consent_version": "v1"}
        widget.save(update_fields=["consent_config"])
        session = self.client.post("/api/v1/webchat/session/", {"widgetKey": widget.public_key}, format="json")
        self.assertEqual(session.status_code, 201, session.content)
        auth = {"Authorization": "Bearer " + session.json()["token"]}
        widget.refresh_from_db()
        accepted = self.client.post("/api/v1/webchat/consent/", {"consentVersion": current_version(widget)},
                                    format="json", headers=auth)
        self.assertEqual(accepted.status_code, 200, accepted.content)
        return widget.integration, auth

    def check_trigger(self, row, kind, caption, file_data):
        with tenant_atomic(self.context):
            work = dispatch.claim(self.context, row.conversation_id)
        self.assertIsNotNone(work)
        self.assertEqual(work.request_id, str(row.public_id))
        trigger = json.loads(work.request.body)["trigger"]
        self.assertEqual((trigger["messageId"], trigger["type"], trigger["text"]), (str(row.trigger_id), kind, caption))
        attachment, = trigger["attachments"]
        name, mime, data = file_data
        self.assertEqual(attachment, {"type": kind, "caption": caption, "filename": name, "mimeType": mime,
                                      "size": len(data), "sha256": sha256(data).hexdigest(), "fileId": attachment["fileId"]})
        return attachment["fileId"]

    def test_web_multipart_image_and_file_with_and_without_caption(self):
        connection, auth = self.web_session()
        cases = [("image", "", IMAGE), ("file", "document caption", DOCUMENT),
                 ("image", "photo caption", IMAGE), ("file", "", DOCUMENT)]
        for _, caption, (name, mime, data) in cases:
            response = self.client.post("/api/v1/webchat/messages/",
                {"file": SimpleUploadedFile(name, data, content_type=mime), "text": caption},
                format="multipart", headers=auth)
            self.assertEqual(response.status_code, 201, response.content)
        conversation = Conversation.objects.get(connection=connection)
        rows = list(ExternalAgentRequest.objects.filter(conversation=conversation).order_by("sequence"))
        self.assertEqual(len(rows), len(cases))
        for row, (kind, caption, data) in zip(rows, cases, strict=True):
            identifier = self.check_trigger(row, kind, caption, data)
            path = f"/api/v1/external-agent/connections/{self.connection.pk}/conversations/{conversation.pk}/files/{identifier}/"
            query = {"authorizationId": str(row.authorization_id)}
            header = {"HTTP_AUTHORIZATION": "Bearer " + self.created["incomingKey"]}
            self.assertEqual(self.client.get(path, query).status_code, 401)
            downloaded = self.client.get(path, query, **header)
            self.assertEqual(downloaded.status_code, 200)
            self.assertEqual(b"".join(downloaded.streaming_content), data[2])
            self.assertEqual(self.callback(row, self.result(row)).status_code, 200)
        self.client.delete(self.url + f"connections/{self.connection.pk}/key/")
        self.assertEqual(self.client.get(path, query, **header).status_code, 401)

    def test_provider_events_keep_attachment_order_vendor_ids_and_deduplication(self):
        for provider in ("TELEGRAM", "MAX", "VK", "EMAIL"):
            with self.subTest(provider=provider):
                self.messaging.provider = provider
                self.messaging.save(update_fields=["provider"])
                for suffix, caption, media in (("captioned", "caption", (IMAGE, DOCUMENT)),
                                               ("unlabelled", "", (DOCUMENT, IMAGE))):
                    vendor_id = f"{provider}-{suffix}"
                    files = tuple(InboundFile(name=name, content_type=mime, content=data,
                                               is_image=mime.startswith("image/")) for name, mime, data in media)
                    inbound = InboundMessage(external_id=vendor_id, user_id=vendor_id, chat_id=vendor_id,
                                             text=caption, display_name="Visitor", files=files)
                    with tenant_atomic(self.context):
                        ingest_inbound(self.messaging, inbound)
                        ingest_inbound(self.messaging, inbound)
                    rows = list(ExternalAgentRequest.objects.filter(conversation__external_chat_id=vendor_id)
                                .select_related("trigger").order_by("sequence"))
                    self.assertEqual([row.trigger.external_id for row in rows], [vendor_id, vendor_id + ":file:1"])
                    for index, (row, data) in enumerate(zip(rows, media, strict=True)):
                        kind = "image" if data[1].startswith("image/") else "file"
                        self.check_trigger(row, kind, caption if index == 0 else "", data)
                        # Settle the external turn without adding a provider-delivered test reply.
                        with tenant_atomic(self.context):
                            finish(row, self.context)

    def test_failed_provider_download_retains_caption_in_public_message(self):
        inbound = InboundMessage(external_id="provider-file", user_id="visitor", chat_id="visitor",
            text="Original caption", display_name="Visitor", files=(InboundFile(name="unavailable.txt"),))
        with tenant_atomic(self.context), patch("chatballs.conversations.transports.download_file", side_effect=OSError):
            ingest_inbound(self.messaging, inbound)
        row = ExternalAgentRequest.objects.get(trigger__external_id=inbound.external_id)
        self.assertIn("Original caption", row.trigger.text)
        self.assertIn("unavailable.txt", row.trigger.text)
        self.assertFalse(row.trigger.attachment)

    def test_builtin_keeps_caption_turn_and_routes_file_only_conversation_to_operator(self):
        agent = select_execution(self.context, self.agent.pk, "builtin")
        agent.provider_integration = Integration.objects.create(organization=self.organization,
            name="Demo model", kind="LLM_PROVIDER", provider="DEMO", secret="demo")
        agent.save(update_fields=["provider_integration"])
        name, mime, data = IMAGE
        image = InboundFile(name=name, content_type=mime, content=data, is_image=True)
        for user, caption in (("captioned", "Original caption"), ("file-only", "")):
            inbound = InboundMessage(external_id=user, user_id=user, chat_id=user, text=caption,
                                     display_name="Visitor", files=(image,))
            with tenant_atomic(self.context):
                ingest_inbound(self.messaging, inbound)
        captioned = Conversation.objects.get(external_chat_id="captioned")
        self.assertEqual(captioned.control_mode, "AI")
        self.assertEqual(list(captioned.messages.order_by("pk").values_list("kind", "text")),
                         [("", "Original caption"), ("file", "")])
        self.assertEqual(list(captioned.messages.filter(ai_turn_state="PENDING").values_list("text", flat=True)),
                         ["Original caption"])
        file_only = Conversation.objects.get(external_chat_id="file-only")
        self.assertEqual((file_only.control_mode, file_only.expected_responder), ("PAUSED", "OPERATOR"))
        self.assertFalse(ExternalAgentRequest.objects.exists())
