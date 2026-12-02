from django.db import transaction

from chatballs.conversations.realtime import inbox_group
from chatballs.realtime import publish

QUEUE_EVENT = "calls.queue.changed"


def queue_changed_on_commit(organization_id):
    transaction.on_commit(lambda: publish(inbox_group(organization_id), {"type": QUEUE_EVENT}))
