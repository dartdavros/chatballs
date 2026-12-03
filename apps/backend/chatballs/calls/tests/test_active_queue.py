from chatballs.calls.lifecycle import transition_call
from chatballs.calls.models import CallStatus
from chatballs.calls.tests.helpers import CallTestCase, create_call_request
from chatballs.testing import TenantAPIClient


class ActiveQueueTests(CallTestCase):
    def test_only_connected_visible_calls_with_actual_staff_and_connection_time(self):
        client = TenantAPIClient()
        client.force_authenticate(self.owner)

        def active():
            response = client.get("/api/v1/calls/queue/")
            self.assertEqual(response.status_code, 200, response.data)
            return response.data["activeCalls"]

        call = create_call_request(conversation_id=self.conversation.pk, initiator=self.owner).call_session
        for status in (CallStatus.ACCEPTED, CallStatus.CONNECTING):
            transition_call(call_session_id=call.pk, target_status=status)
        self.assertEqual(active(), [])
        connected = transition_call(call_session_id=call.pk, target_status=CallStatus.ACTIVE)
        self.assertEqual(active(), [{
            "id": str(call.pk), "contactName": self.contact.name,
            "staffName": self.owner.full_name or self.owner.email,
            "connectedAt": connected.connected_at.isoformat(),
        }])
        client.force_authenticate(self.create_support_operator())
        self.assertEqual(active(), [])
        transition_call(call_session_id=call.pk, target_status=CallStatus.ENDED)
        client.force_authenticate(self.owner)
        self.assertEqual(active(), [])
