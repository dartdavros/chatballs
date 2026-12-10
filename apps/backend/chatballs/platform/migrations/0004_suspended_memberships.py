from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("platform", "0003_incoming_usage")]
    operations = [migrations.AddField(model_name="organizationterms", name="suspended_memberships",
                                      field=models.JSONField(null=True, editable=False))]
