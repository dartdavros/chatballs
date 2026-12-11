import json
from uuid import UUID

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.migrations.executor import MigrationExecutor


TARGET = ("events", "0005_outbox_consumer_admission")
TABLE = "chatballs.outbox_consumer_admission"


class Command(BaseCommand):
    help = "Control PostgreSQL outbox admission during a cloud release."

    def add_arguments(self, parser):
        parser.add_argument("action", choices=("install", "status", "close", "open"))
        parser.add_argument("--release", type=UUID)

    def handle(self, *, action, release, **options):
        if (action in ("close", "open")) != (release is not None):
            raise CommandError("Specify --release for close and open only")
        if action == "install":
            self._install()
        if action in ("close", "open"):
            self._transition(action, release)
        self.stdout.write(json.dumps(self._status(), default=str))

    def _install(self):
        # A retry after a lost response must wait for the original transaction.
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", [TABLE])
            executor = MigrationExecutor(connection)
            if TARGET in executor.loader.applied_migrations:
                return
            plan = executor.migration_plan([TARGET])
            if len(plan) != 1 or plan[0][1]:
                raise CommandError("Install the preceding cloud schema before enabling outbox admission")
            executor.migrate([TARGET], plan=plan)

    def _status(self):
        with connection.cursor() as cursor:
            cursor.execute("SELECT to_regclass(%s)", [TABLE])
            if cursor.fetchone()[0] is None:
                return {"installed": False}
            cursor.execute(f"""
                SELECT active_release, draining_release,
                       (SELECT count(*) FROM events_outboxevent WHERE status = 'PROCESSING')
                  FROM {TABLE} WHERE singleton
            """)
            active, draining, processing = cursor.fetchone()
        return dict(installed=True, active_release=active, draining_release=draining, processing=processing)

    def _transition(self, action, release):
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(f"SELECT active_release, draining_release FROM {TABLE} WHERE singleton FOR UPDATE")
            active, draining = cursor.fetchone()
            if action == "close":
                if draining not in (None, release):
                    raise CommandError("Another release has closed outbox admission")
                if active != release and draining is None:
                    cursor.execute(f"UPDATE {TABLE} SET draining_release = %s WHERE singleton", [release])
            elif active != release or draining is not None:
                if draining != release:
                    raise CommandError("Outbox admission is not closed for this release")
                cursor.execute("SELECT EXISTS (SELECT FROM events_outboxevent WHERE status = 'PROCESSING')")
                if cursor.fetchone()[0]:
                    raise CommandError("Outbox jobs are still in progress")
                cursor.execute(
                    f"UPDATE {TABLE} SET active_release = %s, draining_release = NULL WHERE singleton", [release],
                )
