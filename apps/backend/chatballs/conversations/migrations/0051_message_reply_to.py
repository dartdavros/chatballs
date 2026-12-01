from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("conversations", "0050_alter_conversation_options_alter_message_options"),
        ("tenancy", "0002_cross_tenant_constraints"),
    ]

    operations = [
        migrations.AddField(
            model_name="message",
            name="reply_to",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                related_name="+", to="conversations.message",
            ),
        ),
        migrations.RunSQL(
            """CREATE CONSTRAINT TRIGGER conversations_message_reply_to_tenant_fk
            AFTER INSERT OR UPDATE OF reply_to_id, organization_id ON conversations_message
            DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION
            chatballs.enforce_tenant_fk('conversations_message', 'reply_to_id')""",
            "DROP TRIGGER conversations_message_reply_to_tenant_fk ON conversations_message",
        ),
    ]
