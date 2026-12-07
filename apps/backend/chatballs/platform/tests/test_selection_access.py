"""Сохраняемые ресурсы при понижении тарифа (Cloud) применяются локально."""
from django.test import TestCase, override_settings

from chatballs.identity.models import Organization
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
