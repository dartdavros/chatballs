from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.core import mail
from django.db import connections
from django.test import TransactionTestCase, override_settings

from chatballs.conversations.ingest import ingest_inbound
from chatballs.conversations.models import Conversation
from chatballs.conversations.transports.base import InboundMessage
from chatballs.events.handlers import dispatch
from chatballs.events.models import OutboxEvent
from chatballs.identity.employee_creation import create_employee
from chatballs.identity.employee_invitation_commands import resend, revoke
from chatballs.identity.employee_invitation_queries import pending_invitations_payload
from chatballs.identity.invitation_service import (
    MEMBERSHIP_INVITATION_REQUESTED,
    register_and_accept,
)
from chatballs.identity.models import EmployeeRole, HumanUser, Organization, OrganizationMembership
from chatballs.identity.seat_access import seat_usage
from chatballs.integrations.services import IntegrationInput, create_integration
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.platform.usage import IncomingUnavailable
from chatballs.platform.usage_model import InboundUsage
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic

from .test_organization_terms import terms_snapshot


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class CapacityConcurrencyTests(TransactionTestCase):
    def setUp(self):
        org = Organization.objects.create(name="Concurrent", slug="concurrent-capacity")
        owner = HumanUser.objects.create_user(email="owner@example.test")
        membership = OrganizationMembership.objects.create(organization=org, user=owner, role=EmployeeRole.OWNER)
        self.context = TenantContext.for_membership(membership)
        snapshot = terms_snapshot()
        snapshot["limits"].update(seats=1, incoming=1)
        OrganizationTerms.objects.create(organization=org, version=1, snapshot=snapshot)

    def compete(self, submit):
        start = Barrier(2)
        def run(index):
            try:
                start.wait(timeout=10)
                with tenant_atomic(self.context):
                    return submit(index)
            finally:
                connections.close_all()
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(run, index) for index in (1, 2)]
            return [future.result(timeout=60) for future in futures]

    def test_last_seat_is_reserved_once(self):
        def submit(index):
            outcome = create_employee(self.context, {"email": f"new{index}@example.test",
                "fullName": "Operator", "positionTitle": "Operator", "role": "EMPLOYEE", "passwordMode": "mail"})
            return outcome.problem
        self.assertCountEqual(self.compete(submit), ["", "forbidden"])
        with tenant_atomic(self.context):
            self.assertFalse(OrganizationMembership.objects.filter(role=EmployeeRole.EMPLOYEE).exists())
            rows = pending_invitations_payload(self.context.organization, {})
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["fullName"], "Operator")
            self.assertFalse(HumanUser.objects.filter(email=rows[0]["email"]).exists())
            usage = seat_usage(self.context.organization_id)
            self.assertEqual((usage["free"], usage["reserved"], usage["occupied"]), (0, 1, 0))
            event = OutboxEvent.objects.get(event_type=MEMBERSHIP_INVITATION_REQUESTED)
        dispatch(event)
        self.assertEqual(len(mail.outbox), 1)
        token = mail.outbox[0].body.split("/join?token=", 1)[1].split()[0]
        accepted = register_and_accept(token=token, full_name="Operator", password="Long-and-strong-passphrase-42")
        self.assertEqual(accepted.membership.role, EmployeeRole.EMPLOYEE)
        with tenant_atomic(self.context):
            usage = seat_usage(self.context.organization_id)
            self.assertEqual((usage["free"], usage["reserved"], usage["occupied"]), (0, 0, 1))

    def test_resend_preserves_reservation_and_revocation_frees_it(self):
        with tenant_atomic(self.context):
            result = create_employee(self.context, {"email": "new1@example.test", "fullName": "Operator",
                "positionTitle": "Operator", "role": "EMPLOYEE", "passwordMode": "mail"})
            self.assertTrue(result.data["invited"])
            invitation, = pending_invitations_payload(self.context.organization, {})
            self.assertFalse(resend(self.context, invitation["id"]).problem)
            self.assertEqual(seat_usage(self.context.organization_id)["reserved"], 1)
            self.assertFalse(revoke(self.context, invitation["id"]).problem)
            self.assertEqual(seat_usage(self.context.organization_id)["free"], 1)

    def test_last_incoming_is_accepted_once(self):
        with tenant_atomic(self.context):
            channel = create_integration(context=self.context, data=IntegrationInput(provider="TELEGRAM", name="Channel"))
        def submit(index):
            try:
                ingest_inbound(channel, InboundMessage(str(index), str(index), str(index), "Question", "Customer"))
            except IncomingUnavailable:
                return False
            return True
        self.assertCountEqual(self.compete(submit), [True, False])
        self.assertEqual(Conversation.objects.count(), 1)
        self.assertEqual(InboundUsage.objects.count(), 1)
