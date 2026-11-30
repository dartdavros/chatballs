from django.db import migrations, models

from chatballs.support_portals.models import portal_logo_path


class Migration(migrations.Migration):
    dependencies = [("support_portals", "0013_system_category")]

    operations = [
        migrations.AddField("portalcategory", "link_only", models.BooleanField(default=False)),
        migrations.AddField("portalarticle", "link_only", models.BooleanField(default=False)),
        migrations.AddField(
            "supportportal", "logo",
            models.FileField(blank=True, max_length=255, upload_to=portal_logo_path),
        ),
        migrations.AddField(
            "supportportal", "logo_content_type", models.CharField(blank=True, max_length=64),
        ),
        migrations.AddField("supportportal", "logo_size", models.PositiveIntegerField(default=0)),
    ]
