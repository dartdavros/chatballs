from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import connection
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from chatballs.identity.invitation_service import accept_invitation, refresh_invitation_token
from chatballs.identity.models import EmployeeRole, OrganizationInvitation, OrganizationMembership
from chatballs.identity.test_employee_invitation import InvitationTestBase
from chatballs.integrations.services import IntegrationInput, create_integration
from chatballs.platform.testing import create_platform_operator
from chatballs.support_portals.portal_services import PortalInput, create_portal, set_portal_status
from chatballs.tenancy.context import TenantContext


def terms_snapshot():
    return {
        "schema": 1,
        "period": {"start": "2026-12-01T00:00:00Z", "end": "2027-01-01T00:00:00Z"},
        "features": dict.fromkeys(("group_queues", "supervisors", "escalations", "quality_reviews", "reports"), False),
        "limits": {"seats": 1, "incoming": 300, "hard_incoming_limit": True, "history_months": 3,
                   "connections_per_type": 1, "portals": 1},
        "selected": {"memberships": None, "integrations": None, "portals": None},
    }


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class TermsTestBase(InvitationTestBase):
    def setUp(self):
        super().setUp()
        _, token = create_platform_operator(capabilities=["platform.organizations.apply_terms"])
        self.platform = APIClient()
        self.platform.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        self.url = f"/api/v1/managed/organizations/{self.second.public_id}/terms"
        self.snapshot = terms_snapshot()

    @override_settings(ROOT_URLCONF="chatballs_backend.urls_platform")
    def deliver(self, version=1):
        return self.platform.put(self.url, {"version": version, "snapshot": self.snapshot}, format="json")


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class ManagedTermsTests(TermsTestBase):
    def test_downgrade_suspends_existing_omitted_members_but_new_seats_can_be_used(self):
        from chatballs.identity.models import EmployeeRole, HumanUser, OrganizationMembership
        from chatballs.platform.membership_selection import can_use_workspace

        def employee(name):
            account = HumanUser.objects.create_user(email=f"{name}@seat.test")
            return OrganizationMembership.objects.create(organization=self.second, user=account,
                                                         role=EmployeeRole.EMPLOYEE)

        retained, removed = employee("retained"), employee("removed")
        self.snapshot["selected"]["memberships"] = [retained.pk]
        self.snapshot["limits"]["seats"] = 2
        self.assertEqual(self.deliver().status_code, 200)
        admitted = employee("admitted")
        self.assertTrue(can_use_workspace(retained))
        self.assertFalse(can_use_workspace(removed))
        self.assertTrue(can_use_workspace(admitted))
        self.snapshot["limits"]["seats"] = 3
        self.assertEqual(self.deliver(2).status_code, 200)
        self.assertTrue(can_use_workspace(admitted))

    def test_atomic_versioned_delivery(self):
        self.assertEqual(self.deliver(2).data["appliedVersion"], 2)
        self.assertEqual(self.deliver(2).status_code, 200)
        self.snapshot["limits"]["seats"] = 5
        self.assertEqual(self.deliver(2).status_code, 409)
        self.assertEqual(self.deliver(1).data["appliedVersion"], 2)
        del self.snapshot["features"]["reports"]
        self.assertEqual(self.deliver(3).status_code, 400)
        with override_settings(ROOT_URLCONF="chatballs_backend.urls_platform"):
            self.assertEqual(self.platform.get(self.url).data["appliedVersion"], 2)
            _, token = create_platform_operator()
            self.platform.credentials(HTTP_AUTHORIZATION=f"Token {token}")
            self.assertEqual(self.platform.get(self.url).status_code, 403)

    def test_platform_database_role_can_apply_and_read(self):
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL ROLE chatballs_runtime_platform")
        try:
            response = self.deliver()
            self.assertEqual(response.status_code, 200, response.content)
        finally:
            with connection.cursor() as cursor:
                cursor.execute("RESET ROLE")

    def test_portal_restore_and_connections_by_provider(self):
        self.assertEqual(self.deliver().status_code, 200)
        context = TenantContext.for_membership(self.second_membership)
        portal = create_portal(context=context, data=PortalInput(slug="first", name="First"))
        with self.assertRaises(ValidationError):
            create_portal(context=context, data=PortalInput(slug="second", name="Second"))
        set_portal_status(context=context, portal=portal, status="ARCHIVED")
        create_portal(context=context, data=PortalInput(slug="second", name="Second"))
        with self.assertRaises(ValidationError):
            set_portal_status(context=context, portal=portal, status="DRAFT")
        data = IntegrationInput(provider="TELEGRAM", name="First")
        create_integration(context=context, data=data)
        with self.assertRaises(ValidationError):
            create_integration(context=context, data=IntegrationInput(provider="TELEGRAM", name="Second"))
        create_integration(context=context, data=IntegrationInput(provider="MAX", name="Another provider"))

    def test_reservation_replay_acceptance_and_dismissal(self):
        self.assertEqual(self._create().status_code, 403)
        self.assertEqual(self.deliver().status_code, 200)
        self.assertEqual(self._create().status_code, 201)
        self.assertEqual(self._create().status_code, 400)
        invitation = OrganizationInvitation.objects.get(organization=self.second, revoked_at__isnull=True)
        response = self.client.post(f"/api/v1/employees/invitations/{invitation.pk}/resend/")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self._create("another@example.test").status_code, 403)
        member = accept_invitation(token=refresh_invitation_token(invitation), user=self.person).membership
        self.assertEqual(member.role, EmployeeRole.EMPLOYEE)
        member.block()
        self.assertEqual(self._create("another@example.test").status_code, 403)
        OrganizationMembership.objects.filter(pk=member.pk).update(dismissed_at=timezone.now())
        self.assertLess(self._create("another@example.test").status_code, 300)

    def test_expired_reservation_releases_the_seat(self):
        self.assertEqual(self.deliver().status_code, 200)
        self.assertLess(self._create().status_code, 300)
        OrganizationInvitation.objects.filter(organization=self.second).update(expires_at=timezone.now()-timedelta(seconds=1))
        self.assertLess(self._create("another@example.test").status_code, 300)
