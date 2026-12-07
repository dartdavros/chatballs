"""Сбой опроса подключения: пауза с удвоением и тишина в журнале.

Подключение с ненастоящим токеном раньше писало предупреждение каждые три
секунды. Теперь после сбоя оно пропускается с растущей паузой, журнал видит
первый сбой и восстановление, а курсор при сбое не двигается. Счётчик сбоев и
срок следующей попытки живут в базе, поэтому пауза общая для всех обработчиков
и не теряется при перезапуске. Демо-подключения не опрашиваются вовсе.
"""

from __future__ import annotations

from unittest import mock

from django.test import TestCase
from django.utils import timezone

from chatballs.channels.models import Channel
from chatballs.conversations import poller
from chatballs.conversations.transports import backoff
from chatballs.conversations.transports.errors import PollFailed
from chatballs.identity.models import Organization
from chatballs.integrations.models import Integration, IntegrationKind, IntegrationProvider
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic


class PollBackoffTests(TestCase):
    def setUp(self) -> None:
        self.organization = Organization.objects.create(name="Poll", slug="poll-org")
        self.context = TenantContext.for_resource(self.organization)
        with tenant_atomic(self.organization.id):
            self.channel = Channel.objects.create(organization=self.organization, name="Main", code="main")
            self.integration = Integration.objects.create(
                organization=self.organization,
                kind=IntegrationKind.MESSENGER,
                provider=IntegrationProvider.TELEGRAM,
                name="Bot",
                secret="0000:not-a-token",
                channel=self.channel,
                poll_marker="41",
            )

    def _fail(self, *_args, **_kwargs):
        raise PollFailed("HTTP Error 401: Unauthorized")

    def _poll(self) -> int:
        with tenant_atomic(self.organization.id):
            return poller.poll_all_messengers(self.context)

    def _skip_pause(self) -> None:
        """Пауза истекла: расписание сбрасывается, подключение снова доступно."""
        Integration.objects.filter(pk=self.integration.pk).update(poll_due_at=None)

    def test_delay_doubles_up_to_the_cap(self) -> None:
        self.assertEqual([backoff.delay_seconds(count) for count in (1, 2, 3)], [6.0, 12.0, 24.0])
        self.assertEqual(backoff.delay_seconds(10), backoff.MAX_DELAY_SECONDS)
        self.assertEqual(backoff.delay_seconds(0), 0.0)

    def test_failure_is_logged_once_and_moves_the_schedule(self) -> None:
        with mock.patch.dict(poller.transports._POLL, {IntegrationProvider.TELEGRAM: self._fail}):
            with self.assertLogs("chatballs.conversations.transports.backoff", level="WARNING") as logs:
                self.assertEqual(self._poll(), 0)
            self.assertEqual(len(logs.output), 1)
            self.assertIn("401", logs.output[0])
        self.integration.refresh_from_db()
        self.assertEqual(self.integration.poll_failures, 1)
        self.assertEqual(self.integration.poll_marker, "41")
        self.assertGreater(self.integration.poll_due_at, timezone.now())
        # Пока пауза не вышла, цикл подключение не трогает и журнал молчит.
        with mock.patch.object(poller.transports, "poll") as postponed:
            with self.assertNoLogs("chatballs.conversations.transports.backoff", level="WARNING"):
                self.assertEqual(self._poll(), 0)
        postponed.assert_not_called()

    def test_repeated_failure_grows_the_pause_and_recovery_resets_it(self) -> None:
        with mock.patch.dict(poller.transports._POLL, {IntegrationProvider.TELEGRAM: self._fail}):
            self._poll()
            self._skip_pause()
            self._poll()
        self.integration.refresh_from_db()
        self.assertEqual(self.integration.poll_failures, 2)
        self.assertGreater(
            backoff.delay_seconds(self.integration.poll_failures),
            backoff.delay_seconds(1),
        )

        self._skip_pause()
        with mock.patch.dict(poller.transports._POLL, {IntegrationProvider.TELEGRAM: lambda _i: ([], "42")}):
            with self.assertLogs("chatballs.conversations.transports.backoff", level="INFO") as logs:
                self._poll()
        self.assertIn("recovered", logs.output[0])
        self.integration.refresh_from_db()
        self.assertEqual(self.integration.poll_failures, 0)
        self.assertEqual(self.integration.poll_marker, "42")

    def test_demo_seed_connections_are_not_polled(self) -> None:
        with tenant_atomic(self.organization.id):
            Integration.objects.filter(pk=self.integration.pk).update(config={"demoSeed": True})
            context = TenantContext.for_resource(self.organization)
            with mock.patch("chatballs.conversations.poller.transports.poll") as polled:
                poller.poll_all_messengers(context)
        polled.assert_not_called()
