"""Сохраняемые ресурсы при понижении тарифа (Cloud) применяются локально."""
from django.test import TestCase, override_settings

from chatballs.identity.models import (
    EmployeeRole,
    HumanUser,
    Organization,
    OrganizationMembership,
)
from chatballs.identity.seat_access import seat_denial
from chatballs.platform.selection_access import resource_selected, selected_ids
from chatballs.platform.terms_model import OrganizationTerms

from .test_organization_terms import terms_snapshot


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class SelectionAccessTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name="Cloud", slug="cloud-selection")

    def deliver(self, portals):
        snapshot = terms_snapshot()
        snapshot["selected"]["portals"] = portals
        OrganizationTerms.objects.update_or_create(
            organization_id=self.organization.pk,
            defaults={"version": 1, "snapshot": snapshot},
        )

    def test_missing_selection_keeps_every_resource(self):
        self.deliver(None)
        self.assertIsNone(selected_ids(self.organization.pk, "portals"))
        self.assertTrue(resource_selected(self.organization.pk, "portals", 7))

    def test_selection_suspends_the_rest(self):
        self.deliver([3, 5])
        self.assertEqual(selected_ids(self.organization.pk, "portals"), {3, 5})
        self.assertTrue(resource_selected(self.organization.pk, "portals", 5))
        self.assertFalse(resource_selected(self.organization.pk, "portals", 7))

    @override_settings(CHATBALLS_DELIVERY_MODE="SELF_HOSTED")
    def test_self_hosted_never_restricts(self):
        self.deliver([3])
        self.assertTrue(resource_selected(self.organization.pk, "portals", 7))


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class SeatSelectionTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name="Cloud", slug="cloud-seats")
        self.snapshot = terms_snapshot()
        self.snapshot["limits"]["seats"] = 3
        OrganizationTerms.objects.create(
            organization=self.organization, version=1, snapshot=self.snapshot
        )

    def seat(self, email):
        user = HumanUser.objects.create_user(email=email)
        return OrganizationMembership.objects.create(
            organization=self.organization, user=user, role=EmployeeRole.EMPLOYEE
        )

    def test_selection_frees_seats_outside_the_choice(self):
        first, second, third = (self.seat(f"seat{index}@example.test") for index in range(3))
        self.assertEqual(
            seat_denial(self.organization.pk, EmployeeRole.EMPLOYEE),
            "identity.cloud_seats_exhausted",
        )
        snapshot = {**self.snapshot, "selected": {
            **self.snapshot["selected"], "memberships": [first.pk, second.pk],
        }}
        OrganizationTerms.objects.filter(pk=self.organization.pk).update(snapshot=snapshot)
        self.assertIsNone(seat_denial(self.organization.pk, EmployeeRole.EMPLOYEE))
        # Третий сотрудник сохраняется, но место больше не занимает.
        self.assertFalse(resource_selected(self.organization.pk, "memberships", third.pk))
