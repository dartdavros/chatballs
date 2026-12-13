"""Очередь событий: порядок внутри агрегата и возврат зависших."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest import mock

from django.db import connections, transaction
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from chatballs.events.models import EventOwnership, OutboxEvent, OutboxStatus
from chatballs.events.services import (
    claim_next_outbox_event,
    mark_processed,
    mark_retry,
    release_stale_processing,
)
from chatballs.identity.bootstrap import bootstrap_owner
from chatballs.identity.models import Organization
from chatballs.tenancy.context import TenantActorKind


class OutboxClaimTests(TestCase):
    """Захват событий.

    В проде outbox читает роль platform, в тестах отдельного соединения под неё
    нет — все алиасы смотрят в одну базу. Подменяется только алиас: сами
    запросы те же, что в проде.
    """

    def setUp(self) -> None:
        bootstrap_owner(email="owner@example.com", password="temporary-password")
        self.organization = Organization.objects.get(slug="demo")
        patch = mock.patch("chatballs.events.services.OUTBOX_DB", "default")
        patch.start()
        self.addCleanup(patch.stop)

    def _event(self, aggregate_id: str, event_type: str = "conversation.ai_turn_requested"):
        return OutboxEvent.objects.create(
            aggregate_type="Conversation",
            aggregate_id=aggregate_id,
            event_type=event_type,
            payload={},
            ownership=EventOwnership.TENANT,
            organization=self.organization,
            actor_kind=TenantActorKind.MACHINE,
        )

    def test_second_event_of_the_same_aggregate_waits(self) -> None:
        # Два ответа одному диалогу не считаются параллельно: иначе они
        # приезжают клиенту вперемешку.
        self._event("7")
        self._event("7")

        first = claim_next_outbox_event()
        self.assertIsNotNone(first)
        self.assertIsNone(claim_next_outbox_event())

    def test_other_aggregates_are_not_blocked(self) -> None:
        self._event("7")
        self._event("8")

        self.assertIsNotNone(claim_next_outbox_event())
        self.assertIsNotNone(claim_next_outbox_event())

    def test_retry_backoff_blocks_only_the_same_aggregate(self):
        first = self._event("7")
        second = self._event("7")
        other = self._event("8")
        claimed = claim_next_outbox_event()
        self.assertEqual(claimed.pk, first.pk)
        self.assertTrue(mark_retry(claimed, "delivery unavailable"))
        self.assertEqual(claim_next_outbox_event().pk, other.pk)
        self.assertIsNone(claim_next_outbox_event())
        OutboxEvent.objects.filter(pk=first.pk).update(next_attempt_at=timezone.now())
        self.assertTrue(mark_processed(claim_next_outbox_event()))
        self.assertEqual(claim_next_outbox_event().pk, second.pk)

    def test_stale_processing_returns_to_the_queue(self) -> None:
        # Процесс упал между взятием события и записью результата: без
        # возврата оно осталось бы в работе навсегда, а вместе с ним встал бы
        # весь диалог.
        event = self._event("7")
        claimed = claim_next_outbox_event()
        self.assertEqual(claimed.id, event.id)

        self.assertEqual(release_stale_processing(), 0)

        OutboxEvent.objects.filter(id=event.id).update(
            next_attempt_at=timezone.now() - timedelta(seconds=1)
        )
        self.assertEqual(release_stale_processing(), 1)
        event.refresh_from_db()
        self.assertEqual(event.status, OutboxStatus.PENDING)
        self.assertIsNotNone(claim_next_outbox_event())

    def test_expired_worker_cannot_acknowledge_or_fail_the_new_claim(self):
        self._event("7")
        old = claim_next_outbox_event(lease_seconds=-1)
        self.assertEqual(release_stale_processing(), 1)
        current = claim_next_outbox_event()
        self.assertFalse(mark_processed(old))
        self.assertFalse(mark_retry(old, "late failure"))
        self.assertTrue(mark_processed(current))
        current.refresh_from_db()
        self.assertEqual(current.status, OutboxStatus.PROCESSED)


class ConcurrentOutboxClaimTests(TransactionTestCase):
    def test_locked_head_does_not_allow_a_second_consumer_to_overtake(self):
        def claim_in_another_session():
            try:
                return claim_next_outbox_event().pk
            finally:
                connections.close_all()

        def event(aggregate):
            return OutboxEvent.objects.create(aggregate_type="Release", aggregate_id=aggregate, event_type="changed")

        first = event("one")
        event("one")
        independent = event("two")
        with mock.patch("chatballs.events.services.OUTBOX_DB", "default"), ThreadPoolExecutor(1) as pool:
            with transaction.atomic():
                OutboxEvent.objects.select_for_update().get(pk=first.pk)
                self.assertEqual(pool.submit(claim_in_another_session).result(timeout=15), independent.pk)
            self.assertEqual(claim_next_outbox_event().pk, first.pk)
