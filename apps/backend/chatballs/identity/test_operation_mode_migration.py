from django.db import connection
from django.db.migrations.executor import MigrationExecutor

from chatballs.migration_testing import MigrationTestCase


class OperationModeMigrationTests(MigrationTestCase):
    def test_existing_organization_keeps_autonomous_mode(self):
        previous = [("identity", "0047_merge_rule_actions_main")]
        target = [("identity", "0048_organization_operation_mode")]
        executor = MigrationExecutor(connection)
        executor.migrate(previous)
        old = executor.loader.project_state(previous).apps
        pk = old.get_model("identity", "Organization").objects.create(name="Existing", slug="existing").pk
        executor = MigrationExecutor(connection)
        executor.migrate(target)
        new = executor.loader.project_state(target).apps
        organization = new.get_model("identity", "Organization").objects.get(pk=pk)
        self.assertEqual((organization.operation_mode, organization.operation_mode_version), ("AI_AGENTS", 1))
