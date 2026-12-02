from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

from django.db import connections
from django.test import TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from chatballs.calls.models import CallEndedBy, CallOffer, CallSession, CallStatus
from chatballs.calls.tests.helpers import CallDomainMixin, CallTestCase, expire_stale_calls
from chatballs.channels.models import Channel
from chatballs.identity.group_models import EmployeeGroupMember
from chatballs.identity.models import EmployeeRole, OrganizationMembership
from chatballs.identity.work_status_codes import WorkStatus
from chatballs.identity.work_status_services import change_work_status
from chatballs.presence import touch
from chatballs.tenancy.context import TenantContext
from chatballs.testing import TenantAPIClient
from chatballs.webchat.consent import current_version
from chatballs.webchat.testing import create_web_widget


class QueueSetupMixin:
    settings_url = "/api/v1/company/administration/communication/"
    incoming_url = "/api/v1/calls/incoming/"
    request_url = "/api/v1/webchat/call/request/"

    def setUp(self):
        super().setUp()
        self.widget = create_web_widget(self.channel)
        self.widget.integration.audio_calls_enabled = True
        self.widget.integration.video_calls_enabled = True
        self.widget.integration.save(update_fields=["audio_calls_enabled", "video_calls_enabled"])
        self.visitor = APIClient()
        self.manager = self.staff_client(self.owner)
        self.other_operator = self.create_support_operator()
        other = self.membership(self.other_operator)
        other.role = EmployeeRole.ADMIN
        other.save(update_fields=["role"])
        EmployeeGroupMember.objects.get_or_create(group=self.operators_group, employee=self.membership(self.owner))
        EmployeeGroupMember.objects.get_or_create(group=self.operators_group, employee=other)
        EmployeeGroupMember.objects.get_or_create(group=self.support_group, employee=other)

    def membership(self, user):
        return OrganizationMembership.objects.get(organization=self.organization, user=user)

    def staff_client(self, user):
        client = TenantAPIClient()
        client.force_authenticate(user)
        return client

    def ready(self, user):
        member = self.membership(user)
        touch(self.organization.pk, user.pk)
        change_work_status(
            context=TenantContext.for_membership(member), status=WorkStatus.READY,
            expected_version=member.work_status_version, operation_id=uuid4(),
        )

    def visitor_token(self):
        response = self.visitor.post("/api/v1/webchat/session/", {
            "widgetKey": self.widget.public_key, "consentVersion": current_version(self.widget),
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["token"]

    def settings_patch(self, **changes):
        return self.manager.patch(self.settings_url, {
            "items": [{"id": self.widget.integration_id, **changes}],
        }, format="json")

    def start(self, token, kind="AUDIO"):
        response = self.visitor.post(self.request_url, {"kind": kind}, format="json", HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(response.status_code, 200, response.data)
        return CallSession.objects.get(pk=response.data["call"]["callId"]), response.data["accessToken"]

    def access(self, user, call):
        response = self.staff_client(user).post(f"/api/v1/calls/{call.pk}/access-token/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        return response.data["accessToken"]

    def act(self, action, token):
        return self.visitor.post(f"/api/v1/calls/access/{action}/", HTTP_AUTHORIZATION=f"Bearer {token}")

    def take(self, user, call):
        return self.staff_client(user).post(f"/api/v1/calls/queue/{call.pk}/take/", {}, format="json")


class IncomingCallQueueTests(QueueSetupMixin, CallTestCase):
    def test_shared_fifo_take_releases_other_offer_and_invalidates_old_token(self):
        self.ready(self.owner)
        self.ready(self.other_operator)
        first, _ = self.start(self.visitor_token())
        second, _ = self.start(self.visitor_token())
        old = self.access(first.initiated_by, first)
        operator = second.initiated_by
        client = self.staff_client(operator)
        items = client.get("/api/v1/calls/queue/").data["items"]
        self.assertEqual([row["id"] for row in items], [str(first.pk), str(second.pk)])
        self.assertEqual(items[0]["requestedAt"], first.requested_at.isoformat())
        taken = self.take(operator, first)
        self.assertEqual(taken.status_code, 200, taken.data)
        self.assertEqual(self.take(operator, first).status_code, 200)
        self.assertEqual(self.act("end", old).status_code, 404)
        self.assertEqual(client.get("/api/v1/calls/queue/").data["items"], [])
        self.assertEqual(self.take(operator, second).status_code, 409)
        second.refresh_from_db()
        self.assertIsNone(second.initiated_by_id)
        self.assertEqual(second.status, CallStatus.REQUESTED)

    def test_work_status_group_and_deadline_apply_to_list_and_claim(self):
        self.settings_patch(callQueue={"groupIds": [self.support_group.pk], "ringSeconds": 20, "waitSeconds": 90})
        call, _ = self.start(self.visitor_token())
        self.assertEqual(self.take(self.other_operator, call).status_code, 409)
        self.ready(self.owner)
        self.assertEqual(self.manager.get("/api/v1/calls/queue/").data["items"], [])
        self.assertEqual(self.take(self.owner, call).status_code, 403)
        self.ready(self.other_operator)
        CallSession.objects.filter(pk=call.pk).update(queue_deadline=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.take(self.other_operator, call).status_code, 409)

    def test_queue_policy_is_per_entry_point_and_validates_order_and_time(self):
        other_channel = Channel.objects.create(
            organization=self.organization, group=self.operators_group, code="second-call-queue", name="Second",
        )
        second = create_web_widget(other_channel)
        order = [self.support_group.pk, self.operators_group.pk]
        policy = {"groupIds": order, "ringSeconds": 15, "waitSeconds": 60}
        saved = self.settings_patch(callQueue=policy)
        self.assertEqual(saved.status_code, 200, saved.data)
        loaded = self.manager.get(self.settings_url)
        entries = {entry["id"]: entry for entry in loaded.data["items"]}
        self.assertEqual(entries[self.widget.integration_id]["callQueue"], policy)
        self.assertEqual(entries[second.integration_id]["callQueue"]["ringSeconds"], 20)
        self.assertTrue(set(order).issubset({group["id"] for group in loaded.data["groups"]}))
        from chatballs.integrations.web_config import normalized_web_config

        self.widget.integration.refresh_from_db()
        updated = normalized_web_config({}, previous=self.widget.integration.config)
        self.assertEqual(updated["callQueue"], policy)
        self.assertIn(self.operators_group.pk, entries[second.integration_id]["queueGroupIds"])
        for patch in (
            {**policy, "waitSeconds": 10},
            {**policy, "groupIds": [order[0], order[0]]},
            {**policy, "groupIds": [2**31]},
        ):
            self.assertEqual(self.settings_patch(callQueue=patch).status_code, 400)
        self.assertEqual(self.manager.get(self.settings_url).data, loaded.data)

    def test_decline_passes_same_call_to_next_group_and_revokes_previous_access(self):
        self.ready(self.owner)
        self.ready(self.other_operator)
        policy = {"groupIds": [self.support_group.pk, self.operators_group.pk], "ringSeconds": 45, "waitSeconds": 120}
        self.assertEqual(self.settings_patch(callQueue=policy).status_code, 200)
        call, customer = self.start(self.visitor_token())
        self.assertEqual(call.initiated_by_id, self.other_operator.pk)
        self.assertLessEqual(call.offer_expires_at - call.requested_at, timedelta(seconds=46))
        previous = self.access(self.other_operator, call)
        self.assertEqual(self.act("decline", previous).status_code, 200)
        call.refresh_from_db()
        self.assertEqual((call.status, call.initiated_by_id), (CallStatus.RINGING, self.owner.pk))
        self.assertEqual(self.act("accept", previous).status_code, 404)
        self.assertEqual(self.act("end", previous).status_code, 404)
        self.assertIsNone(self.staff_client(self.other_operator).get(self.incoming_url).data["call"])
        self.assertEqual(self.manager.get(self.incoming_url).data["call"]["id"], str(call.pk))
        accepted = self.act("accept", self.access(self.owner, call))
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertEqual(self.act("end", customer).data["call"]["callId"], str(call.pk))
        self.assertEqual(list(call.offers.order_by("offered_at").values_list("user_id", flat=True)),
                         [self.other_operator.pk, self.owner.pk])

    def test_fifo_timeout_and_total_deadline(self):
        first, customer = self.start(self.visitor_token())
        second, _ = self.start(self.visitor_token())
        self.assertEqual((first.status, second.status), (CallStatus.REQUESTED, CallStatus.REQUESTED))
        self.ready(self.owner)
        expire_stale_calls(self.organization)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual((first.initiated_by_id, second.initiated_by_id), (self.owner.pk, None))
        self.ready(self.other_operator)
        CallSession.objects.filter(pk=first.pk).update(offer_expires_at=timezone.now() - timedelta(seconds=1))
        expire_stale_calls(self.organization)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual((first.initiated_by_id, second.initiated_by_id), (self.other_operator.pk, self.owner.pk))
        CallSession.objects.filter(pk=first.pk).update(queue_deadline=timezone.now() - timedelta(seconds=1))
        expire_stale_calls(self.organization)
        first.refresh_from_db()
        self.assertEqual((first.status, first.ended_by), (CallStatus.MISSED, CallEndedBy.TIMEOUT))
        state = self.act("state", customer)
        self.assertEqual(state.status_code, 200, state.data)
        self.assertEqual(state.data["call"]["status"], CallStatus.MISSED)

    def test_assignee_first_then_operator_longest_without_offer(self):
        self.ready(self.owner)
        self.ready(self.other_operator)
        token = self.visitor_token()
        self.assertEqual(self.visitor.post("/api/v1/webchat/messages/", {"text": "Incoming"},
                         format="json", HTTP_AUTHORIZATION=f"Bearer {token}").status_code, 201)
        from chatballs.conversations.models import Conversation

        conversation = Conversation.objects.get(connection=self.widget.integration)
        conversation.assigned_operator = self.other_operator
        conversation.save(update_fields=["assigned_operator"])
        assigned, customer = self.start(token)
        self.assertEqual(assigned.initiated_by_id, self.other_operator.pk)
        self.assertEqual(self.act("decline", self.access(self.other_operator, assigned)).status_code, 200)
        assigned.refresh_from_db()
        self.assertEqual(assigned.initiated_by_id, self.owner.pk)
        answer = self.act("accept", self.access(self.owner, assigned))
        self.assertEqual(answer.status_code, 200, answer.data)
        conversation.refresh_from_db()
        self.assertEqual(conversation.assigned_operator_id, self.other_operator.pk)
        self.act("end", customer)
        first, first_customer = self.start(self.visitor_token())
        self.assertEqual(first.initiated_by_id, self.other_operator.pk)
        self.act("end", first_customer)
        second, _ = self.start(self.visitor_token())
        self.assertEqual(second.initiated_by_id, self.owner.pk)
        self.assertEqual(CallOffer.objects.filter(organization=self.organization).count(), 4)


class ConcurrentQueueTakeTests(QueueSetupMixin, CallDomainMixin, TransactionTestCase):
    def test_two_operators_take_one_waiting_call(self):
        call, _ = self.start(self.visitor_token())
        self.ready(self.owner)
        self.ready(self.other_operator)
        gate = Barrier(2)

        def take(user):
            try:
                gate.wait(timeout=10)
                return self.take(user, call).status_code, user.pk
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            result = dict(pool.map(take, (self.owner, self.other_operator)))
        self.assertEqual(set(result), {200, 409})
        call.refresh_from_db()
        self.assertEqual((call.status, call.initiated_by_id), (CallStatus.ACCEPTED, result[200]))
        self.assertEqual(list(call.participants.filter(side="STAFF").values_list("user_id", flat=True)), [result[200]])
