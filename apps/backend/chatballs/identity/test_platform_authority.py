from django.test import TestCase, override_settings
from django.utils import timezone

from chatballs.identity.instance_access import can_manage_platform
from chatballs.identity.instance_settings import InstanceSettings, invalidate_cache
from chatballs.identity.models import HumanUser, Organization, OrganizationMembership
from chatballs.testing import TenantAPIClient


@override_settings(CHATBALLS_DELIVERY_MODE="SELF_HOSTED")
class PlatformAuthorityTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name="Platform", slug="platform-authority")
        self.user = HumanUser.objects.create_user(email="admin@platform.test")
        self.membership = OrganizationMembership.objects.create(
            organization=self.organization, user=self.user, role="ADMIN",
        )
        self.client = TenantAPIClient()
        self.client.force_authenticate(self.user)
        InstanceSettings.load()
        self.addCleanup(invalidate_cache)

    def test_admin_manages_platform_and_authority_is_revoked_immediately(self):
        self.assertTrue(can_manage_platform(self.user))
        response = self.client.patch("/api/v1/instance/settings/", {
            "externalChecksEnabled": False,
        }, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        self.membership.blocked_at = timezone.now()
        self.membership.save(update_fields=["blocked_at"])
        self.assertFalse(can_manage_platform(self.user))
        self.assertEqual(self.client.get("/api/v1/instance/settings/").status_code, 403)

    def test_turn_authority_cannot_be_bypassed_in_mixed_platform_patch(self):
        original_host = InstanceSettings.objects.get(pk=1).public_host
        response = self.client.patch("/api/v1/instance/settings/", {
            "publicHost": "new.example.test", "turn": {},
        }, format="json")
        self.assertEqual(response.status_code, 403, response.content)
        self.assertEqual(InstanceSettings.objects.get(pk=1).public_host, original_host)

    @override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
    def test_cloud_manager_cannot_read_or_change_installation_settings(self):
        for role in ("ADMIN", "OWNER"):
            self.membership.role = role
            self.membership.save(update_fields=["role"])
            self.assertEqual(self.client.get("/api/v1/instance/settings/").status_code, 403)
            self.assertEqual(self.client.patch("/api/v1/instance/settings/", {
                "externalChecksEnabled": False,
            }, format="json").status_code, 403)

    @override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
    def test_cloud_instance_flag_cannot_expose_installation_or_demo(self):
        self.user.is_instance_admin = True
        self.user.save(update_fields=["is_instance_admin"])
        self.assertFalse(can_manage_platform(self.user))
        for path in ("instance/settings/", "instance/storage/", "company/demo/"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get("/api/v1/" + path).status_code, 403)
        self.assertEqual(self.client.post("/api/v1/company/demo/").status_code, 403)
        self.assertEqual(self.client.delete("/api/v1/company/demo/").status_code, 403)
        self.assertEqual(self.client.post("/api/v1/company/demo/reinstall/").status_code, 403)

    @override_settings(CHATBALLS_DELIVERY_MODE="CLOUD", EMAIL_HOST="smtp.example.org",
                       DEFAULT_FROM_EMAIL="notifications@example.org")
    def test_cloud_sender_uses_deployment_configuration(self):
        from chatballs.identity.transactional_mail import account_transport

        InstanceSettings.objects.filter(pk=1).update(email_host="old.invalid", email_from="stale@example.org")
        _, sender = account_transport()
        self.assertEqual(sender, "notifications@example.org")

    def test_employee_has_no_platform_authority(self):
        self.membership.role = "EMPLOYEE"
        self.membership.save(update_fields=["role"])
        self.assertFalse(can_manage_platform(self.user))
        self.assertEqual(self.client.get("/api/v1/instance/update/announcements/").status_code, 403)
