from uuid import uuid4

from django.db import connection
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from chatballs.identity.models import HumanUser, OrganizationMembership
from chatballs.platform.testing import create_platform_operator


@override_settings(ROOT_URLCONF="chatballs_backend.urls_platform", CHATBALLS_DELIVERY_MODE="CLOUD")
class VerifiedOrganizationTests(TestCase):
    def test_provision_checks_identity_and_replays_as_runtime_role(self):
        person = HumanUser.objects.create_user("person@example.test")
        other = HumanUser.objects.create_user("other@example.test")
        _, reader = create_platform_operator(capabilities=["platform.organizations.read_usage"])
        _, writer = create_platform_operator(capabilities=["platform.registrations.provision_verified"])
        client = APIClient()
        key = uuid4()
        route = f"/api/v1/managed/registrations/{key}/organization"
        data = {"email": person.email, "account_id": person.pk}
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL ROLE chatballs_runtime_platform")
        try:
            client.credentials(HTTP_AUTHORIZATION=f"Token {reader}")
            self.assertEqual(client.put(route, data, format="json").status_code, 403)
            client.credentials(HTTP_AUTHORIZATION=f"Token {writer}")
            mismatch = client.put(route, {**data, "account_id": other.pk}, format="json")
            self.assertEqual(mismatch.status_code, 409, mismatch.content)
            created = client.put(route, data, format="json")
            self.assertEqual(created.status_code, 201, created.content)
            again = client.put(route, data, format="json")
            self.assertEqual(again.status_code, 200)
            self.assertEqual(again.data, created.data)
            self.assertEqual(client.put(route, {"account_id": other.pk, "email": other.email}, format="json").status_code, 409)
        finally:
            with connection.cursor() as cursor:
                cursor.execute("RESET ROLE")
        self.assertTrue(OrganizationMembership.objects.filter(
            user=person, organization__public_id=created.data["organizationPublicId"], role="OWNER",
        ).exists())
