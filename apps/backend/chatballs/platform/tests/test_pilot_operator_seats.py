from asgiref.sync import async_to_sync
from channels.testing import WebsocketCommunicator
from django.db import connection
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from chatballs.identity.invitation_service import accept_invitation, refresh_invitation_token
from chatballs.identity.models import (
    EmployeeRole,
    HumanUser,
    Organization,
    OrganizationInvitation,
    OrganizationMembership,
)
from chatballs.identity.seat_access import seat_denial, seat_usage
from chatballs.platform.membership_selection import can_use_workspace
from chatballs.platform.pilot_operator_seats import pilot_operator_roster
from chatballs.platform.testing import create_platform_operator
from chatballs.platform.tests.test_organization_terms import TermsTestBase, terms_snapshot
from chatballs_backend.asgi_app import application


class PilotOperatorSeatTests(TermsTestBase):
    def employee(self, name, *, blocked=False):
        user = HumanUser.objects.create_user(email=f"{name}@seat.test", full_name=name)
        return OrganizationMembership.objects.create(
            organization=self.second, user=user, role=EmployeeRole.EMPLOYEE,
            blocked_at=timezone.now() if blocked else None,
        )

    def apply(self, version):
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL ROLE chatballs_runtime_platform")
        try:
            response = self.deliver(version)
            self.assertEqual(response.status_code, 200, response.content)
        finally:
            with connection.cursor() as cursor:
                cursor.execute("RESET ROLE")

    def test_suspend_restore_and_change_operators_and_reservations(self):
        self.snapshot["limits"]["seats"] = 6
        self.apply(1)
        alpha, beta, blocked = self.employee("Alpha"), self.employee("Beta"), self.employee("Blocked", blocked=True)
        self.assertEqual(self._create().status_code, 201)
        invitation = OrganizationInvitation.objects.get(organization=self.second, email=self.person.email)

        self.snapshot["limits"]["seats"] = 2
        self.snapshot["pilot_operators"] = {"revision": 2, "memberships": [], "invitations": []}
        self.apply(2)
        self.assertTrue(can_use_workspace(self.second_membership))
        self.assertTrue(all(not can_use_workspace(member) for member in (alpha, beta, blocked)))
        self.assertEqual(seat_usage(self.second.pk)["reserved"], 0)
        self.assertEqual(seat_denial(self.second.pk, invitation.role, invitation_id=invitation.pk),
                         "identity.cloud_seats_exhausted")
        roster = pilot_operator_roster(self.second.pk)["items"]
        self.assertEqual([row["status"] for row in roster], ["active", "active", "invited", "blocked"])
        self.assertFalse(any(row["selected"] for row in roster))

        self.snapshot["pilot_operators"] = {"revision": 3, "memberships": [alpha.pk], "invitations": [invitation.pk]}
        self.apply(3)
        self.apply(3)
        self.assertTrue(can_use_workspace(alpha))
        self.assertFalse(can_use_workspace(beta))
        self.assertEqual(seat_usage(self.second.pk)["reserved"], 1)
        accepted = accept_invitation(token=refresh_invitation_token(invitation), user=self.person).membership
        self.assertTrue(can_use_workspace(accepted))
        self.assertEqual(seat_usage(self.second.pk)["occupied"], 2)

        self.snapshot["pilot_operators"] = {"revision": 4, "memberships": [blocked.pk, beta.pk], "invitations": []}
        self.apply(4)
        self.snapshot["period"] = {"start": "2027-01-01T00:00:00Z", "end": "2027-02-01T00:00:00Z"}
        self.apply(5)
        self.assertTrue(can_use_workspace(beta))
        self.assertFalse(can_use_workspace(alpha))
        self.assertFalse(can_use_workspace(accepted))
        blocked.refresh_from_db()
        self.assertIsNotNone(blocked.blocked_at)
        self.assertIsNone(alpha.dismissed_at)

    def test_transition_within_limit_keeps_access(self):
        alpha = self.employee("Alpha")
        self.snapshot["limits"]["seats"] = 6
        self.apply(1)
        self.snapshot["limits"]["seats"] = 2
        self.snapshot["pilot_operators"] = {"revision": 2, "memberships": [], "invitations": []}
        self.apply(2)
        self.assertTrue(can_use_workspace(alpha))
        self.assertIsNone(pilot_operator_roster(self.second.pk))


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class PilotOperatorAccessTests(TransactionTestCase):
    def test_selected_operator_recovers_http_and_websocket_access(self):
        organization = Organization.objects.create(name="Pilot access", slug="pilot-seat-access")
        restored, suspended = [
            OrganizationMembership.objects.create(organization=organization, role=EmployeeRole.EMPLOYEE,
                user=HumanUser.objects.create_user(email=f"pilot-{number}@seat.test"))
            for number in range(2)
        ]
        _, token = create_platform_operator(capabilities=["platform.organizations.apply_terms"])
        platform = APIClient()
        platform.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        endpoint = f"/api/v1/managed/organizations/{organization.public_id}/terms"
        snapshot = terms_snapshot()
        with override_settings(ROOT_URLCONF="chatballs_backend.urls_platform"):
            snapshot["pilot_operators"] = {"revision": 1, "memberships": [], "invitations": []}
            self.assertEqual(platform.put(endpoint, {"version": 1, "snapshot": snapshot}, format="json").status_code, 200)
            snapshot["pilot_operators"] = {"revision": 2, "memberships": [restored.pk], "invitations": []}
            self.assertEqual(platform.put(endpoint, {"version": 2, "snapshot": snapshot}, format="json").status_code, 200)

        for member, allowed in ((restored, True), (suspended, False)):
            client = APIClient()
            client.force_login(member.user)
            path = f"/api/v1/organizations/{organization.public_id}/employees/me/work-status/"
            self.assertEqual(client.get(path).status_code, 200 if allowed else 404)
            connected, code = async_to_sync(self.connect)(member.user, organization.public_id)
            self.assertEqual(connected, allowed)
            if not allowed:
                self.assertEqual(code, 4403)

    async def connect(self, user, public_id):
        socket = WebsocketCommunicator(application, f"/ws/organizations/{public_id}/conversations/")
        socket.scope["user"] = user
        connected, code = await socket.connect(timeout=10)
        if connected:
            await socket.disconnect()
        return connected, code
