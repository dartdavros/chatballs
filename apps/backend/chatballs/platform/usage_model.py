from uuid import uuid4

from django.db import models


class InboundUsage(models.Model):
    organization = models.ForeignKey("identity.Organization", on_delete=models.CASCADE)
    # Preserve the usage record when the source conversation is removed.
    conversation_id = models.PositiveBigIntegerField()
    event_id = models.UUIDField(default=uuid4, unique=True)
    received_at = models.DateTimeField()
    terms_version = models.PositiveBigIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["organization", "conversation_id"], name="cloud_first_incoming")
        ]
        indexes = [models.Index(fields=["organization", "received_at"], name="cloud_usage_period")]

    def __str__(self):
        return str(self.event_id)
