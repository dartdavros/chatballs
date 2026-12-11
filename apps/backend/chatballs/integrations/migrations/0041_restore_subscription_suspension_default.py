from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("integrations", "0040_subscription_suspension")]
    operations = [
        # Databases that already applied the original 0040 still need the default.
        # Keep it on reversal because the corrected 0040 already declares it.
        migrations.RunSQL(
            "ALTER TABLE integrations_integration ALTER COLUMN suspended_by_subscription SET DEFAULT false",
            reverse_sql=migrations.RunSQL.noop,
        ),
    ]
