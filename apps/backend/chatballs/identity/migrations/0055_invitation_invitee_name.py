from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("identity", "0054_demo_shop_state")]

    operations = [
        migrations.AddField(
            model_name="organizationinvitation",
            name="invitee_name",
            field=models.CharField(max_length=255, blank=True, default="", db_default=""),
        ),
    ]
