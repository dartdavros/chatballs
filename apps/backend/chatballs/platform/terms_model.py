from django.db import models


class OrganizationTerms(models.Model):
    organization = models.OneToOneField(
        "identity.Organization", on_delete=models.CASCADE, primary_key=True
    )
    version = models.PositiveBigIntegerField()
    snapshot = models.JSONField()
    suspended_memberships = models.JSONField(null=True, editable=False)
    pilot_operator_state = models.JSONField(null=True, editable=False)
    applied_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.organization_id}:{self.version}"
