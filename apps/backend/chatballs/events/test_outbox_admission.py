import json
import os
from io import StringIO
from unittest.mock import patch
from uuid import uuid4

from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import DatabaseError, transaction
from django.test import TestCase

from chatballs.events.models import OutboxEvent, OutboxStatus
from chatballs.events.outbox_admission import admission_denied
from chatballs.events.services import (
    DomainEvent,
    claim_next_outbox_event,
    enqueue_event,
    mark_processed,
)


class OutboxAdmissionTests(TestCase):
    @staticmethod
    def control(action, release=None):
        output = StringIO()
        call_command("cloud_outbox_admission", action, release=release, stdout=output)
        return json.loads(output.getvalue())

    @staticmethod
    def write_status(event, status):
        return OutboxEvent.objects.filter(pk=event.pk).update(status=status)

    def assert_rejected(self, event, status):
        with self.assertRaises(DatabaseError) as error, transaction.atomic():
            self.write_status(event, status)
        self.assertTrue(admission_denied(error.exception))

    def test_release_drains_legacy_and_admits_only_the_new_generation(self):
        release = uuid4()
        legacy = enqueue_event(DomainEvent("Conversation", "1", "message", {}))
        self.write_status(legacy, OutboxStatus.PROCESSING)

        self.assertEqual(self.control("close", release)["processing"], 1)
        pending = enqueue_event(DomainEvent("Conversation", "1", "message", {}))
        self.assert_rejected(pending, OutboxStatus.PROCESSING)
        self.assert_rejected(legacy, OutboxStatus.PENDING)
        with self.assertRaises(CommandError):
            self.control("open", release)
        self.assertEqual(self.write_status(legacy, OutboxStatus.PROCESSED), 1)

        self.assertEqual(self.control("open", release)["active_release"], str(release))
        self.assertIsNone(self.control("close", release)["draining_release"])
        self.assert_rejected(pending, OutboxStatus.PROCESSING)
        self.assert_rejected(legacy, OutboxStatus.FAILED)

        with patch.dict(os.environ, {"CHATBALLS_EVENT_RELEASE_ID": str(release)}), \
                patch("chatballs.events.services.OUTBOX_DB", "default"):
            self.assertEqual(claim_next_outbox_event().pk, pending.pk)
            next_release = uuid4()
            self.assertEqual(self.control("close", next_release)["active_release"], str(release))
            pending.refresh_from_db()
            self.assertTrue(mark_processed(pending))
        self.assertEqual(self.control("open", next_release)["active_release"], str(next_release))
        pending.refresh_from_db()
        self.assertEqual(pending.status, OutboxStatus.PROCESSED)
