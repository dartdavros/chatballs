from uuid import uuid4

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from chatballs.calls.lifecycle import transition_call
from chatballs.calls.models import CallEndedBy, CallSession, CallStatus
from chatballs.calls.services import issue_staff_access_token
from chatballs.channels.models import Channel
from chatballs.conversations.models import Message, MessageAuthor
from chatballs.identity.bootstrap import bootstrap_owner
from chatballs.identity.models import Organization, OrganizationMembership
from chatballs.identity.work_status_codes import WorkStatus
from chatballs.identity.work_status_services import change_work_status
from chatballs.presence import touch
from chatballs.tenancy.context import TenantContext
from chatballs.testing import TenantAPIClient
from chatballs.webchat.consent import current_version
from chatballs.webchat.testing import create_web_widget


class WidgetHandoffBase(TestCase):
    def setUp(self):
        bootstrap_owner(email="handoff-owner@example.com", password="temporary-password")
        self.organization = Organization.objects.get(slug="demo")
        channel = Channel.objects.create(organization=self.organization, code="widget-handoff", name="Widget")
        self.widget = create_web_widget(channel)
        self.client = APIClient()

    def session_token(self):
        response = self.client.post(
            "/api/v1/webchat/session/",
            {"widgetKey": self.widget.public_key, "consentVersion": current_version(self.widget)},
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["token"]

    def post(self, path, token, **data):
        return self.client.post(path, data, format="json", HTTP_AUTHORIZATION=f"Bearer {token}")

    def receiving_operator(self):
        employee = OrganizationMembership.objects.get(
            organization=self.organization, user__email="handoff-owner@example.com",
        )
        context = TenantContext.for_membership(employee)
        change_work_status(context=context, status=WorkStatus.READY, expected_version=0, operation_id=uuid4())
        return employee, context


class WidgetHandoffTests(WidgetHandoffBase):
    def test_message_reply_is_persisted_and_other_sessions_cannot_reference_it(self):
        url = "/api/v1/webchat/messages/"
        token = self.session_token()
        self.assertEqual(self.post(url, token, text="Original").status_code, 201)
        original = Message.objects.get(author_type=MessageAuthor.CONTACT, text="Original")
        self.assertEqual(self.post(url, self.session_token(), text="Wrong", replyTo=original.pk).status_code, 400)
        self.assertEqual(self.post(url, token, text="Reply", replyTo=original.pk).status_code, 201)
        reply = Message.objects.get(author_type=MessageAuthor.CONTACT, text="Reply")
        self.assertEqual(reply.reply_to_id, original.pk)
        history = self.client.get(url, HTTP_AUTHORIZATION=f"Bearer {token}").data["messages"]
        payload = next(message for message in history if message["id"] == reply.pk)
        self.assertEqual(payload["replyTo"], original.pk)
        self.assertEqual(payload["replyQuote"]["text"], "Original")

    def test_text_and_captioned_file_retries_preserve_one_quote_per_send(self):
        url = "/api/v1/webchat/messages/"
        token = self.session_token()
        operation_id = str(uuid4())
        for _ in range(2):
            response = self.post(url, token, text="Original", operationId=operation_id)
            self.assertEqual(response.status_code, 201, response.data)
        original = Message.objects.get(author_type=MessageAuthor.CONTACT, text="Original")

        file_operation_id = str(uuid4())
        for _ in range(2):
            response = self.client.post(url, {
                "file": SimpleUploadedFile("details.txt", b"Details", content_type="text/plain"),
                "text": "Caption", "replyTo": original.pk, "operationId": file_operation_id,
            }, format="multipart", HTTP_AUTHORIZATION=f"Bearer {token}")
            self.assertEqual(response.status_code, 201, response.data)
        changed = self.client.post(url, {
            "file": SimpleUploadedFile("details.txt", b"Changed bytes", content_type="text/plain"),
            "text": "Caption", "replyTo": original.pk, "operationId": file_operation_id,
        }, format="multipart", HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(changed.status_code, 409, changed.data)
        self.assertEqual(self.post(url, token, text="Different", operationId=operation_id).status_code, 409)
        authored = original.conversation.messages.filter(author_type=MessageAuthor.CONTACT)
        self.assertEqual(authored.count(), 3)
        self.assertEqual(authored.get(reply_to=original).text, "Caption")
        self.assertEqual(self.post(url, self.session_token(), text="Other visitor", operationId=operation_id).status_code, 201)
        self.assertTrue(Message.objects.filter(text="Other visitor").exists())

    def test_operator_reply_quote_is_available_to_widget_after_source_cursor(self):
        token = self.session_token()
        widget_url = "/api/v1/webchat/messages/"
        self.assertEqual(self.post(widget_url, token, text="Customer original").status_code, 201)
        source = Message.objects.get(author_type=MessageAuthor.CONTACT, text="Customer original")
        operator = TenantAPIClient()
        employee = OrganizationMembership.objects.get(
            organization=self.organization, user__email="handoff-owner@example.com",
        )
        operator.force_authenticate(employee.user)
        endpoint = f"/api/v1/conversations/{source.conversation_id}/messages/"
        operation = str(uuid4())
        response = operator.post(endpoint, {"text": "Staff reply", "replyTo": source.pk},
                                 format="json", HTTP_IDEMPOTENCY_KEY=operation)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["message"]["replyQuote"]["id"], source.pk)
        history = self.client.get(f"{widget_url}?since={source.pk}", HTTP_AUTHORIZATION=f"Bearer {token}").data
        message = next(item for item in history["messages"] if item["id"] == response.data["message"]["id"])
        self.assertEqual(message["replyQuote"]["text"], "Customer original")
        self.assertEqual(message["replyQuote"]["author"], MessageAuthor.CONTACT)

    def test_customer_call_is_idempotent_and_only_receiving_operator_can_answer(self):
        employee, context = self.receiving_operator()
        integration = self.widget.integration
        integration.audio_calls_enabled = True
        integration.save(update_fields=["audio_calls_enabled"])
        token = self.session_token()
        request_url = "/api/v1/webchat/call/request/"
        offline = self.post(request_url, token, kind="AUDIO")
        self.assertEqual(offline.status_code, 200, offline.data)
        self.assertEqual(offline.data["call"]["status"], CallStatus.REQUESTED)
        touch(self.organization.pk, employee.user_id)
        first = self.post(request_url, token, kind="AUDIO")
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(first.data["call"]["callId"], offline.data["call"]["callId"])
        second = self.post(request_url, token, kind="AUDIO")
        self.assertEqual(second.status_code, 200, second.data)
        self.assertEqual(first.data["call"]["callId"], second.data["call"]["callId"])
        self.assertEqual(first.data["call"]["initiatorSide"], "CUSTOMER")
        operator = TenantAPIClient()
        operator.force_authenticate(employee.user)
        incoming = operator.get("/api/v1/calls/incoming/")
        self.assertEqual(incoming.status_code, 200, incoming.data)
        self.assertEqual(incoming.data["call"]["id"], first.data["call"]["callId"])
        answer_url = "/api/v1/calls/access/accept/"
        self.assertEqual(self.post(answer_url, first.data["accessToken"]).status_code, 404)
        call = CallSession.objects.get(pk=first.data["call"]["callId"])
        staff_token = issue_staff_access_token(context=context, call_session=call)
        answer = self.post(answer_url, staff_token)
        self.assertEqual(answer.status_code, 200, answer.data)
        self.assertEqual(answer.data["call"]["status"], CallStatus.ACCEPTED)
        call.conversation.refresh_from_db()
        self.assertEqual(call.conversation.assigned_operator_id, employee.user_id)
        type(call.invite).objects.filter(call_session=call).update(expires_at=timezone.now())
        reopened = self.post("/api/v1/webchat/call/open/", token)
        self.assertEqual(reopened.status_code, 200, reopened.data)
        self.assertEqual(reopened.data["call"]["callId"], first.data["call"]["callId"])

    def test_disabling_a_call_kind_cancels_only_pending_calls_of_that_kind(self):
        employee, context = self.receiving_operator()
        touch(self.organization.pk, employee.user_id)
        operator = TenantAPIClient()
        operator.force_authenticate(employee.user)

        def save_flags(audio, video):
            result = operator.patch("/api/v1/company/administration/communication/", {
                "items": [{"id": self.widget.integration_id, "audioCalls": audio, "videoCalls": video}],
            }, format="json")
            self.assertEqual(result.status_code, 200, result.data)

        def start(kind):
            token = self.session_token()
            result = self.post("/api/v1/webchat/call/request/", token, kind=kind)
            self.assertEqual(result.status_code, 200, result.data)
            return token, CallSession.objects.get(pk=result.data["call"]["callId"])

        save_flags(True, True)
        token, waiting = start("AUDIO")
        save_flags(True, False)
        waiting.refresh_from_db()
        self.assertEqual(waiting.status, CallStatus.RINGING)
        save_flags(False, True)
        waiting.refresh_from_db()
        self.assertEqual((waiting.status, waiting.ended_by), (CallStatus.CANCELLED, CallEndedBy.SYSTEM))
        polling = self.client.get("/api/v1/webchat/messages/", HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertIsNone(polling.data.get("call"))
        self.assertTrue(waiting.conversation.messages.filter(system_params={"callSettingDisabled": True}).exists())

        token, established = start("VIDEO")
        staff_token = issue_staff_access_token(context=context, call_session=established)
        self.assertEqual(self.post("/api/v1/calls/access/accept/", staff_token).status_code, 200)
        for status in (CallStatus.ACCEPTED, CallStatus.CONNECTING, CallStatus.ACTIVE):
            if status != CallStatus.ACCEPTED:
                transition_call(call_session_id=established.pk, target_status=status)
            save_flags(False, False)
            established.refresh_from_db()
            self.assertEqual(established.status, status)
            self.assertEqual(self.post("/api/v1/webchat/call/open/", token).status_code, 200)
            save_flags(False, True)

    def test_call_switches_update_the_open_widget_and_are_enforced_independently(self):
        token = self.session_token()
        employee = OrganizationMembership.objects.get(
            organization=self.organization, user__email="handoff-owner@example.com",
        )
        operator = TenantAPIClient()
        operator.force_authenticate(employee.user)
        settings_url = "/api/v1/company/administration/communication/"
        for audio, video in ((False, True), (True, False), (True, True)):
            flags = {"audioCalls": audio, "videoCalls": video}
            saved = operator.patch(settings_url, {"items": [{"id": self.widget.integration_id, **flags}]}, format="json")
            self.assertEqual(saved.status_code, 200, saved.data)
            poll = self.client.get("/api/v1/webchat/messages/", HTTP_AUTHORIZATION=f"Bearer {token}")
            self.assertEqual(poll.data["callFeatures"], flags)
            config = self.client.get("/api/v1/webchat/config/", {"widgetKey": self.widget.public_key})
            self.assertEqual({key: config.data["features"][key] for key in flags}, flags)
            for kind, enabled in (("AUDIO", audio), ("VIDEO", video)):
                request_token = self.session_token()
                result = self.post("/api/v1/webchat/call/request/", request_token, kind=kind)
                self.assertEqual(result.status_code, 200 if enabled else 403, result.data)
