"""Retry physical media deletion independently of the subscription transaction."""
import logging
from datetime import timedelta

from django.utils import timezone

from chatballs.conversations.retention_models import RetainedMediaDeletion
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.storage_backends import DynamicTenantStorage

logger = logging.getLogger(__name__)


def drain(context, limit):
    for _ in range(limit):
        with tenant_atomic(context):
            item = (RetainedMediaDeletion.objects.select_for_update(skip_locked=True)
                    .filter(organization_id=context.organization_id, next_attempt_at__lte=timezone.now())
                    .order_by("next_attempt_at", "id").first())
            if item is None:
                return
            try:
                DynamicTenantStorage().delete_retained(item.object_key)
            except Exception:
                # The storage SDK can fail after accepting a delete. The object
                # key is unique per upload and the same delete can be retried.
                logger.warning("Retention media deletion %s remains pending", item.pk)
                item.next_attempt_at = timezone.now() + timedelta(minutes=5)
                item.save(update_fields=["next_attempt_at"])
            else:
                item.delete()
