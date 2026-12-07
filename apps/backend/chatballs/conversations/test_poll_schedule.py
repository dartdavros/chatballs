"""Расписание опроса: право обработки, срок следующего опроса и защита курсора."""

from datetime import timedelta
from unittest import mock

from django.utils import timezone

from chatballs.conversations import poll_schedule, poller
from chatballs.conversations.email_workflow_test_base import EmailWorkflowTestBase


class PollScheduleTests(EmailWorkflowTestBase):
    def connection_is_available(self) -> bool:
        self.mailbox.refresh_from_db()
        return (
            poll_schedule.eligible_queryset(self.context, None)
            .filter(pk=self.mailbox.pk)
            .filter(poll_schedule.available())
            .exists()
        )

    def claim(self, owner="worker-a"):
        return poll_schedule.claim(self.context, owner=owner, eligible=poll_schedule.eligible_queryset(self.context, None))

    def test_claimed_connection_is_not_taken_again_until_the_lease_expires(self):
        taken = self.claim()
        self.assertIsNotNone(taken)
        self.assertEqual(taken.poll_lease_owner, "worker-a")
        # Пока право живо, подключение не берёт ни этот, ни соседний обработчик.
        self.assertIsNone(self.claim("worker-b"))
        self.assertIsNone(self.claim())
        self.mailbox.refresh_from_db()
        self.mailbox.poll_lease_until = timezone.now() - timedelta(seconds=1)
        self.mailbox.poll_lease_owner = ""
        self.mailbox.save(update_fields=["poll_lease_until", "poll_lease_owner"])
        self.assertIsNotNone(self.claim("worker-b"))

    def test_schedule_moves_next_poll_and_frees_the_lease(self):
        self.claim()
        self.assertTrue(poll_schedule.advance(self.context, self.mailbox.pk, owner="worker-a", marker="7:42"))
        self.mailbox.refresh_from_db()
        self.assertEqual(self.mailbox.poll_marker, "7:42")
        self.assertEqual(self.mailbox.poll_lease_owner, "")
        self.assertIsNone(self.mailbox.poll_lease_until)
        self.assertGreater(self.mailbox.poll_due_at, timezone.now())
        # Следующий цикл подключение не забирает: срок ещё не подошёл.
        self.assertIsNone(self.claim())

    def test_lost_lease_cannot_move_the_cursor(self):
        self.claim(owner="worker-a")
        # Чужой обработчик не трогает ни курсор, ни расписание.
        self.assertFalse(
            poll_schedule.advance(self.context, self.mailbox.pk, owner="worker-b", marker="stale")
        )
        self.assertFalse(
            poll_schedule.advance(self.context, self.mailbox.pk, owner="worker-b", failures=1)
        )
        self.mailbox.refresh_from_db()
        self.assertEqual(self.mailbox.poll_marker, "")
        self.assertIsNone(self.mailbox.poll_due_at)
        self.assertEqual(self.mailbox.poll_failures, 0)
        self.assertEqual(self.mailbox.poll_lease_owner, "worker-a")
        # Владелец права закрывает цикл: курсор не тронут, следующий опрос назначен.
        self.assertTrue(
            poll_schedule.advance(self.context, self.mailbox.pk, owner="worker-a", failures=1)
        )
        self.mailbox.refresh_from_db()
        self.assertEqual(self.mailbox.poll_marker, "")
        self.assertIsNotNone(self.mailbox.poll_due_at)
        self.assertEqual(self.mailbox.poll_failures, 1)
        self.assertEqual(self.mailbox.poll_lease_owner, "")

    def test_failed_poll_is_retried_later_and_does_not_hold_the_lease(self):
        with mock.patch.object(poller.transports, "poll", side_effect=RuntimeError("provider down")):
            accepted = poller.poll_all_messengers(self.context)
        self.assertEqual(accepted, 0)
        self.mailbox.refresh_from_db()
        self.assertIsNone(self.mailbox.poll_lease_until)
        self.assertGreater(self.mailbox.poll_due_at, timezone.now())
        self.assertFalse(self.connection_is_available())

    def test_incomplete_batch_keeps_the_cursor(self):
        with mock.patch.object(poller.transports, "poll", return_value=([object()], "7:42")), mock.patch.object(
            poller, "_ingest_polled", side_effect=RuntimeError("ingest failed")
        ):
            poller.poll_all_messengers(self.context)
        self.mailbox.refresh_from_db()
        self.assertEqual(self.mailbox.poll_marker, "")
        self.assertGreater(self.mailbox.poll_due_at, timezone.now())

    def test_complete_batch_moves_the_cursor(self):
        with mock.patch.object(poller.transports, "poll", return_value=([], "7:42")):
            poller.poll_all_messengers(self.context)
        self.mailbox.refresh_from_db()
        self.assertEqual(self.mailbox.poll_marker, "7:42")

    def test_polling_runs_without_an_outer_transaction(self):
        """Опрос сам открывает короткие транзакции: общей на организацию быть не должно."""
        with mock.patch.object(poller.transports, "poll", return_value=([], "7:42")):
            self.assertEqual(poller.poll_all_messengers(self.context), 0)
