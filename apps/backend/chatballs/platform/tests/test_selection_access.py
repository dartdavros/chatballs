"""Сохраняемые ресурсы при понижении тарифа (Cloud) применяются локально."""
from datetime import timedelta

from django.test import TestCase, override_settings
from django.utils import timezone

from chatballs.identity.employee_queries import list_employees
from chatballs.identity.models import (
    EmployeeRole,
    HumanUser,
    Organization,
    OrganizationInvitation,
    OrganizationMembership,
)
from chatballs.identity.seat_access import seat_denial, seat_usage
from chatballs.platform.selection_access import resource_selected, selected_ids
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.tenancy.context import TenantContext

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


def membership_for(organization, email, role=EmployeeRole.EMPLOYEE, **values):
    user = HumanUser.objects.create_user(email=email)
    return OrganizationMembership.objects.create(
        organization=organization, user=user, role=role, **values,
    )


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class SeatUsageTests(TestCase):
    """Показ занятости операторских мест: оплачено, занято, зарезервировано, свободно."""

    def setUp(self):
        self.organization = Organization.objects.create(name="Cloud", slug="cloud-usage")
        snapshot = terms_snapshot()
        snapshot["limits"]["seats"] = 5
        self.snapshot = snapshot
        OrganizationTerms.objects.create(
            organization=self.organization, version=1, snapshot=snapshot
        )
        self.admin = membership_for(self.organization, "admin@usage.test", EmployeeRole.ADMIN)
        self.context = TenantContext.for_membership(self.admin)

    def invite(self, email):
        return OrganizationInvitation.objects.create(
            organization=self.organization, email=email, role=EmployeeRole.EMPLOYEE,
            token_hash=f"token-{email}", expires_at=timezone.now() + timedelta(days=3),
        )

    def usage(self):
        return seat_usage(self.organization.pk)

    def test_paid_occupied_reserved_and_free(self):
        operator = membership_for(self.organization, "operator@usage.test")
        occupants = [{"membership_id": operator.pk, "name": "operator@usage.test", "role": "EMPLOYEE",
                      "status": "active"}]
        self.assertEqual(self.usage(), {"paid": 5, "occupied": 1, "reserved": 0, "free": 4,
                                        "occupants": occupants})
        self.invite("invited@usage.test")
        self.assertEqual(self.usage(), {"paid": 5, "occupied": 1, "reserved": 1, "free": 3,
                                        "occupants": occupants})

    def test_owner_and_administrator_occupy_no_seat(self):
        self.assertEqual(self.usage()["occupied"], 0)

    def test_blocked_operator_keeps_the_seat(self):
        membership_for(self.organization, "blocked@usage.test", blocked_at=timezone.now())
        self.assertEqual(self.usage()["occupied"], 1)

    def test_dismissal_frees_the_seat_and_expiry_releases_the_reserve(self):
        # Увольнение закрывает доступ: dismissed_at несовместим с открытым доступом.
        membership_for(self.organization, "gone@usage.test",
                       dismissed_at=timezone.now(), blocked_at=timezone.now())
        expired = self.invite("late@usage.test")
        expired.expires_at = timezone.now() - timedelta(days=1)
        expired.save()
        self.assertEqual(self.usage(), {"paid": 5, "occupied": 0, "reserved": 0, "free": 5, "occupants": []})

    def test_supervisor_occupies_a_seat(self):
        membership_for(self.organization, "super@usage.test", EmployeeRole.SUPERVISOR)
        self.assertEqual(self.usage()["occupied"], 1)

    @override_settings(CHATBALLS_DELIVERY_MODE="SELF_HOSTED")
    def test_self_hosted_reports_no_seat_usage(self):
        self.assertIsNone(self.usage())

    def test_employee_list_carries_the_seat_block(self):
        membership_for(self.organization, "operator@usage.test")
        self.assertEqual(
            list_employees(self.context, {})["seats"],
            {"paid": 5, "occupied": 1, "reserved": 0, "free": 4, "occupants": [{
                "membership_id": OrganizationMembership.objects.get(user__email="operator@usage.test").pk,
                "name": "operator@usage.test", "role": "EMPLOYEE", "status": "active",
            }]},
        )

    def test_occupants_list_who_holds_a_seat(self):
        operator = membership_for(self.organization, "operator@usage.test")
        blocked = membership_for(self.organization, "blocked@usage.test", blocked_at=timezone.now())
        rows = {row["membership_id"]: row for row in self.usage()["occupants"]}
        self.assertEqual(set(rows), {operator.pk, blocked.pk})
        self.assertEqual(rows[operator.pk], {"membership_id": operator.pk, "name": "operator@usage.test",
                                             "role": "EMPLOYEE", "status": "active"})
        self.assertEqual(rows[blocked.pk]["status"], "blocked")

    def test_empty_selection_means_nobody_keeps_a_seat(self):
        membership = membership_for(self.organization, "operator@usage.test")
        snapshot = {**self.snapshot, "selected": {**self.snapshot["selected"], "memberships": []}}
        OrganizationTerms.objects.filter(pk=self.organization.pk).update(snapshot=snapshot)
        self.assertEqual(selected_ids(self.organization.pk, "memberships"), set())
        self.assertFalse(resource_selected(self.organization.pk, "memberships", membership.pk))

    def test_absent_selection_places_no_restriction(self):
        membership = membership_for(self.organization, "operator@usage.test")
        self.assertIsNone(selected_ids(self.organization.pk, "memberships"))
        self.assertTrue(resource_selected(self.organization.pk, "memberships", membership.pk))
