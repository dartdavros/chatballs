from django.db import connection
from django.test import TransactionTestCase

from chatballs.events.tenant_cycles import for_each_tenant
from chatballs.identity.models import Organization
from chatballs.tenancy.database import current_tenant_id


class TenantCycleTests(TransactionTestCase):
    def test_database_failure_for_one_organization_does_not_skip_the_next(self):
        first = Organization.objects.create(name="First", slug="first-cycle")
        second = Organization.objects.create(name="Second", slug="second-cycle")
        handled = []

        def maintain(context):
            self.assertEqual(current_tenant_id(), context.organization_id)
            if context.organization_id == first.pk:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT 1 / 0")
            handled.append(context.organization_id)

        with self.assertLogs("chatballs.events.tenant_cycles", level="ERROR"):
            for_each_tenant(maintain, "Maintenance failed")
        self.assertIn(second.pk, handled)
        self.assertNotIn(first.pk, handled)
        self.assertIsNone(current_tenant_id())
