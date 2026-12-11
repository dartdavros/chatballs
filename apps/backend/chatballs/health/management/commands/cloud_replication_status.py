import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from redis import Redis


class Command(BaseCommand):
    help = "Read PostgreSQL WAL and Redis replication offsets visible from this cloud app."

    def handle(self, *args, **options):
        if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
            raise CommandError("Cloud deployment required")
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_is_in_recovery(), host(inet_server_addr())")
            standby, address = cursor.fetchone()
        with Redis.from_url(settings.CACHES["default"]["LOCATION"], socket_timeout=5,
                            socket_connect_timeout=5) as redis:
            info = redis.info("replication")
        self.stdout.write(json.dumps({"postgres_primary": not standby, "postgres_address": address,
                                      "redis_primary": info.get("role") == "master",
                                      "redis_replication_id": info.get("master_replid")}))
