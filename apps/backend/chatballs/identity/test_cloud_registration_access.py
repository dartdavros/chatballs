from uuid import uuid4

from django.db import connection
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from chatballs.identity.auth.registration import create_verified_account
from chatballs.identity.models import HumanUser, Organization, OrganizationMembership
from chatballs.identity.registration_provider import RegistrationRejected
from chatballs.support_portals.models import SupportPortal
from chatballs.support_portals.statuses import PortalStatus


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class CloudAccountTests(TestCase):
    def test_new_verified_account_uses_app_role_and_starts_without_membership(self):
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL ROLE chatballs_runtime_app")
        try:
            account = create_verified_account("new@example.test", {"password": "private-passphrase-2043"})
            self.assertTrue(account.check_password("private-passphrase-2043"))
            self.assertTrue(account.is_active)
            self.assertFalse(account.is_staff or account.is_superuser)
        finally:
            with connection.cursor() as cursor:
                cursor.execute("RESET ROLE")
        self.assertFalse(OrganizationMembership.objects.filter(user=account).exists())

    def test_existing_account_uses_regular_login_and_retains_its_password(self):
        account = HumanUser.objects.create_user("existing@example.test", password="existing-passphrase-42")
        with self.assertRaises(RegistrationRejected):
            create_verified_account(account.email, {"password": "different-passphrase-38"})
        account.refresh_from_db()
        self.assertTrue(account.check_password("existing-passphrase-42"))
        client = APIClient()
        for action in ("confirm", "resume"):
            response = client.post(f"/api/v1/auth/registration/{action}/", {"registration_id": str(uuid4())},
                                   format="json")
            self.assertIn(response.status_code, (401, 403))

    def test_management_session_rechecks_role_in_target_organization(self):
        account = HumanUser.objects.create_user("manager@example.test")
        org = Organization.objects.create(name="First", slug="management-first")
        other = Organization.objects.create(name="Second", slug="management-second")
        membership = OrganizationMembership.objects.create(user=account, organization=org, role="ADMIN")
        OrganizationMembership.objects.create(user=account, organization=other, role="EMPLOYEE")
        client = APIClient()
        client.force_login(account)
        url = f"/api/v1/organizations/{org.public_id}/management-session/"
        self.assertEqual(client.get(url).status_code, 200)
        self.assertEqual(client.get(url).json()["account_name"], "manager@example.test")
        self.assertEqual(client.get(url.replace(str(org.public_id), str(other.public_id))).status_code, 403)
        published = SupportPortal.objects.create(
            organization=org, name="Help", slug="first-help", hosted_domain="first-help.localhost",
            status=PortalStatus.PUBLISHED,
        )
        SupportPortal.objects.create(
            organization=org, name="Draft", slug="first-draft", hosted_domain="first-draft.localhost",
        )
        SupportPortal.objects.create(
            organization=other, name="Other", slug="other-help", hosted_domain="other-help.localhost",
            status=PortalStatus.PUBLISHED,
        )
        self.assertEqual(client.get(url + "portals/").json(), {"items": [{"id": published.pk, "name": "Help"}]})
        self.assertEqual(client.get(url.replace(str(org.public_id), str(other.public_id)) + "portals/").status_code, 403)
        membership.block()
        self.assertEqual(client.get(url).status_code, 404)
