from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("integrations", "0037_ai_provider_presets")]

    operations = [
        migrations.AddField(
            model_name="integration",
            name="poll_due_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="integration",
            name="poll_lease_owner",
            field=models.CharField(blank=True, max_length=64),
        ),
        migrations.AddField(
            model_name="integration",
            name="poll_lease_until",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddIndex(
            model_name="integration",
            index=models.Index(fields=["poll_due_at"], name="integration_poll_due_idx"),
        ),
    ]
