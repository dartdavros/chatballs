from django.db import models
from django.utils import timezone


class RetainedMediaDeletion(models.Model):
    """Object keys waiting for physical deletion after a committed retention purge."""
    organization = models.ForeignKey("identity.Organization", on_delete=models.PROTECT)
    object_key = models.CharField(max_length=512)
    next_attempt_at = models.DateTimeField(default=timezone.now)

    class Meta:
        indexes = [models.Index(fields=["organization", "next_attempt_at", "id"], name="retention_media_due")]

    def __str__(self):
        return f"RetainedMediaDeletion #{self.pk} (organization={self.organization_id})"
