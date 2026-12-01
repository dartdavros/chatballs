from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("calls", "0005_callsession_kind")]

    operations = [
        migrations.AddField(
            model_name="callsession",
            name="initiator_side",
            field=models.CharField(
                choices=[("STAFF", "Сотрудник"), ("CUSTOMER", "Клиент")],
                default="STAFF", max_length=16,
            ),
        ),
    ]
