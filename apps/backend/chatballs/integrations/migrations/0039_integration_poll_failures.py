from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("integrations", "0038_integration_poll_schedule")]

    operations = [
        migrations.AddField(
            model_name="integration",
            name="poll_failures",
            field=models.PositiveIntegerField(default=0),
        ),
    ]
