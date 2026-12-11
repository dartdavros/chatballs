import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from chatballs.events.cloud_poller import PAUSED, status


class Command(BaseCommand):
    help = "Report the actual PostgreSQL polling leader; drain or enable this cloud worker."

    def add_arguments(self, parser):
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument("--drain", action="store_true")
        mode.add_argument("--enable", action="store_true")

    def handle(self, *args, **options):
        if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
            raise CommandError("Cloud deployment required")
        if options["drain"]:
            PAUSED.touch(mode=0o600, exist_ok=True)
        elif options["enable"]:
            PAUSED.unlink(missing_ok=True)
        self.stdout.write(json.dumps(status()))
