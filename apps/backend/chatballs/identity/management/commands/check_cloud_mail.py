"""Verify the worker transport and account link origin without creating mail or tokens."""
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from chatballs.identity.instance_settings import public_base_url
from chatballs.identity.transactional_mail import account_transport, require_cloud_smtp


class Command(BaseCommand):
    help = "Check Cloud account mail settings. --connect performs SMTP login and NOOP only."

    def add_arguments(self, parser):
        parser.add_argument("--connect", action="store_true")
        parser.add_argument("--expected-origin", required=True)

    def handle(self, *args, **options):
        if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
            raise CommandError("Cloud deployment required")
        expected = options["expected_origin"].rstrip("/")
        if not expected.startswith("https://") or public_base_url() != expected:
            raise CommandError("Cloud account link origin mismatch")
        try:
            connection, sender = account_transport()
            require_cloud_smtp(connection, sender)
        except Exception as exc:
            raise CommandError(f"Cloud mail settings unavailable ({type(exc).__name__})") from None
        if options["connect"]:
            try:
                with connection:
                    if connection.connection.noop()[0] != 250:
                        raise CommandError("SMTP NOOP rejected")
            except Exception as exc:
                raise CommandError(f"Cloud SMTP check failed ({type(exc).__name__})") from None
        return "Cloud SMTP NOOP accepted" if options["connect"] else "Cloud SMTP settings validated"
