from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("integrations", "0041_restore_subscription_suspension_default")]
    operations = [
        migrations.AddField(
            model_name="integration", name="retired_at",
            field=models.DateTimeField(null=True, editable=False),
        ),
        migrations.RunSQL(
            "GRANT SELECT (retired_at) ON integrations_integration TO chatballs_runtime_platform",
            "REVOKE SELECT (retired_at) ON integrations_integration FROM chatballs_runtime_platform",
        ),
        migrations.RemoveConstraint(
            model_name="integration", name="uniq_integration_org_provider_name",
        ),
        migrations.AddConstraint(
            model_name="integration",
            constraint=models.UniqueConstraint(
                fields=["organization", "provider", "name"],
                condition=models.Q(retired_at__isnull=True),
                name="uniq_integration_org_provider_name",
            ),
        ),
    ]
