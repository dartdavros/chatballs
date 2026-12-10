from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("platform", "0004_suspended_memberships")]
    operations = [
        migrations.AddField(
            model_name="organizationterms", name="pilot_operator_state",
            field=models.JSONField(null=True, editable=False),
        ),
    ]
