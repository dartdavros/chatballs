"""Exercise historical schemas without rewinding the suite's shared database."""

from uuid import uuid4

from django.db import connection
from django.test import SimpleTestCase


class MigrationTestCase(SimpleTestCase):
    databases = {"default"}

    def run(self, result=None):
        try:
            return super().run(result)
        finally:
            # unittest skips registered cleanups on Ctrl+C during a migration.
            self.doCleanups()

    def setUp(self):
        super().setUp()
        original = connection.settings_dict["NAME"]
        database = "test_migration_" + uuid4().hex
        quoted = connection.ops.quote_name(database)
        connection.close()
        with connection._nodb_cursor() as cursor:
            cursor.execute(f"CREATE DATABASE {quoted} TEMPLATE template0")
        self.addCleanup(self._restore_database, original, quoted)
        connection.settings_dict["NAME"] = database

    def _restore_database(self, original, quoted):
        try:
            connection.close()
        finally:
            connection.settings_dict["NAME"] = original
            with connection._nodb_cursor() as cursor:
                cursor.execute(f"DROP DATABASE {quoted}")
