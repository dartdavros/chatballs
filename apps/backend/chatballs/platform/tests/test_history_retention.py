"""Срок хранения переписки (Cloud): скрытие по дате, открытие при повышении,
удаление содержимого после 30 дней непрерывного скрытия.
См. Chatballs-Cloud-Tariffs → «История и вложения»."""

from datetime import timedelta
from tempfile import TemporaryDirectory

from django.core.files.base import ContentFile
from django.db import transaction

from django.test import TestCase, override_settings
from django.utils import timezone

from chatballs.channels.models import Channel
from chatballs.conversations.models import (
    Contact,
    Conversation,
    Message,
    MessageAuthor,
)
from chatballs.identity.models import (
    EmployeeRole,
    HumanUser,
    Organization,
    OrganizationMembership,
)
from chatballs.integrations.models import (
    Integration,
    IntegrationKind,
    IntegrationProvider,
)
from chatballs.platform.history_access import message_is_visible, visible_messages
from chatballs.platform.history_retention import cleanup
from chatballs.conversations.retention_models import RetainedMediaDeletion
from chatballs.tenancy.database import tenant_atomic
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.tenancy.context import TenantContext

from .test_organization_terms import terms_snapshot

MONTHS_3 = 3


def snapshot_with_months(months):
    snapshot = terms_snapshot()
    snapshot["limits"]["history_months"] = months
    return snapshot


@override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
class HistoryRetentionTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name="Cloud", slug="cloud-history")
        owner = HumanUser.objects.create_user(email="owner-history@example.test")
        membership = OrganizationMembership.objects.create(
            organization=self.organization, user=owner, role=EmployeeRole.OWNER
        )
        self.context = TenantContext.for_membership(membership)
        OrganizationTerms.objects.create(
            organization=self.organization, version=1, snapshot=snapshot_with_months(MONTHS_3)
        )
        channel = Channel.objects.create(organization=self.organization, code="line", name="Линия")
        connection = Integration.objects.create(
            organization=self.organization, kind=IntegrationKind.MESSENGER,
            provider=IntegrationProvider.TELEGRAM, name="bot", channel=channel,
        )
        contact = Contact.objects.create(organization=self.organization, name="Иван")
        self.conversation = Conversation.objects.create(
            organization=self.organization, channel=channel, connection=connection, contact=contact,
        )

    def message(self, *, days_ago, text="Реплика"):
        message = Message.objects.create(
            conversation=self.conversation, author_type=MessageAuthor.CONTACT, text=text,
        )
        # created_at — auto_now_add: сдвигаем его отдельным update.
        Message.including_tests.filter(pk=message.pk).update(
            created_at=timezone.now() - timedelta(days=days_ago)
        )
        message.refresh_from_db()
        return message

    def test_window_hides_old_messages(self):
        fresh = self.message(days_ago=10)
        old = self.message(days_ago=200)
        visible = set(
            visible_messages(Message.objects.all(), self.organization.pk).values_list("pk", flat=True)
        )
        self.assertEqual(visible, {fresh.pk})
        self.assertTrue(message_is_visible(fresh))
        self.assertFalse(message_is_visible(old))

    def test_missing_cloud_terms_hide_history_without_erasing_it(self):
        old = self.message(days_ago=200)
        Message.including_tests.filter(pk=old.pk).update(hidden_since=timezone.now() - timedelta(days=40))
        OrganizationTerms.objects.filter(pk=self.organization.pk).delete()
        self.assertFalse(message_is_visible(old))
        self.assertFalse(visible_messages(Message.objects.all(), self.organization.pk).exists())
        self.assertEqual(cleanup(self.context), 0)
        old.refresh_from_db()
        self.assertTrue(old.text)
        self.assertIsNone(old.content_cleared_at)
        with override_settings(CHATBALLS_DELIVERY_MODE="SELF_HOSTED"):
            self.assertTrue(message_is_visible(old))

    def test_content_is_cleared_after_thirty_days_hidden(self):
        old = self.message(days_ago=200, text="Секрет")
        self.assertEqual(cleanup(self.context), 0)
        old.refresh_from_db()
        self.assertIsNotNone(old.hidden_since)
        Message.including_tests.filter(pk=old.pk).update(
            hidden_since=timezone.now() - timedelta(days=31)
        )
        self.assertEqual(cleanup(self.context), 1)
        old.refresh_from_db()
        self.assertIsNotNone(old.content_cleared_at)
        self.assertEqual(old.text, "")
        self.assertFalse(message_is_visible(old))

    def test_upgrade_reveals_retained_history(self):
        old = self.message(days_ago=200)
        cleanup(self.context)
        old.refresh_from_db()
        self.assertIsNotNone(old.hidden_since)
        OrganizationTerms.objects.filter(pk=self.organization.pk).update(
            snapshot=snapshot_with_months(24)
        )
        cleanup(self.context)
        old.refresh_from_db()
        self.assertIsNone(old.hidden_since)
        self.assertTrue(message_is_visible(old))

    def test_media_survives_rollback_and_is_deleted_after_committed_purge(self):
        with TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root, DEBUG=True), tenant_atomic(self.context):
            old = self.message(days_ago=200)
            old.attachment.save("attachment.txt", ContentFile(b"retention"))
            key = old.attachment.name
            storage = old.attachment.storage
            Message.including_tests.filter(pk=old.pk).update(hidden_since=timezone.now() - timedelta(days=31))
            with transaction.atomic():
                self.assertEqual(cleanup(self.context), 1)
                self.assertTrue(RetainedMediaDeletion.objects.filter(object_key=key).exists())
                self.assertTrue(storage.exists(key))
                transaction.set_rollback(True)
            self.assertFalse(RetainedMediaDeletion.objects.filter(object_key=key).exists())
            self.assertTrue(storage.exists(key))
            with self.captureOnCommitCallbacks(execute=True):
                self.assertEqual(cleanup(self.context), 1)
            self.assertFalse(storage.exists(key))
            self.assertFalse(RetainedMediaDeletion.objects.filter(object_key=key).exists())
