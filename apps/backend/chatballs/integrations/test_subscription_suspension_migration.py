from django.db import connection
from django.db.migrations.executor import MigrationExecutor

from chatballs.migration_testing import MigrationTestCase


class SubscriptionSuspensionMigrationTests(MigrationTestCase):
    before_suspension = [("integrations", "0039_integration_poll_failures")]
    added_suspension = [("integrations", "0040_subscription_suspension")]
    repaired_default = [("integrations", "0041_restore_subscription_suspension_default")]

    @staticmethod
    def _migrate(target):
        executor = MigrationExecutor(connection)
        executor.migrate(target)
        return executor.loader.project_state(target).apps

    @staticmethod
    def _create_connection(model, organization_id, name):
        return model.objects.create(
            organization_id=organization_id, name=name, kind="SERVICE", provider="ADAPTER",
        )

    def test_previous_version_can_create_connections_on_both_upgrade_paths(self):
        old_apps = self._migrate(self.before_suspension)
        organization = old_apps.get_model("identity", "Organization").objects.create(
            name="Rolling upgrade", slug="rolling-upgrade",
        )
        OldIntegration = old_apps.get_model("integrations", "Integration")
        original = self._create_connection(OldIntegration, organization.pk, "Before migration")

        new_apps = self._migrate(self.added_suspension)
        NewIntegration = new_apps.get_model("integrations", "Integration")
        added_on_old_node = self._create_connection(OldIntegration, organization.pk, "During rollout")
        self.assertIs(NewIntegration.objects.get(pk=original.pk).suspended_by_subscription, False)
        self.assertIs(NewIntegration.objects.get(pk=added_on_old_node.pk).suspended_by_subscription, False)

        # Reproduce a database that applied 0040 before the default was added.
        NewIntegration.objects.filter(pk=original.pk).update(is_active=False, suspended_by_subscription=True)
        with connection.cursor() as cursor:
            cursor.execute(
                "ALTER TABLE integrations_integration ALTER COLUMN suspended_by_subscription DROP DEFAULT",
            )
        self._migrate(self.repaired_default)

        added_after_repair = self._create_connection(OldIntegration, organization.pk, "After repairing 0040")
        self.assertIs(NewIntegration.objects.get(pk=added_after_repair.pk).suspended_by_subscription, False)
        self.assertIs(NewIntegration.objects.get(pk=original.pk).suspended_by_subscription, True)
