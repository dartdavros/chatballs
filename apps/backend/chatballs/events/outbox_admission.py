import os
from contextlib import contextmanager
from uuid import UUID

from django.db import connections, transaction


SETTING = "chatballs.outbox_consumer_release"


def admission_denied(error):
    return getattr(error.__cause__, "sqlstate", None) == "CB001"


@contextmanager
def consumer_transaction(using):
    connection = connections[using]
    nested = connection.in_atomic_block
    release = os.environ.get("CHATBALLS_EVENT_RELEASE_ID")
    with transaction.atomic(using=using):
        if release:
            with connection.cursor() as cursor:
                cursor.execute("SELECT current_setting(%s, true)", [SETTING])
                previous = cursor.fetchone()[0] or ""
                cursor.execute("SELECT set_config(%s, %s, true)", [SETTING, str(UUID(release))])
        yield
        if release and nested:
            with connection.cursor() as cursor:
                cursor.execute("SELECT set_config(%s, %s, true)", [SETTING, previous])
