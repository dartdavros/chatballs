import django.db.models.deletion
from django.db import migrations, models

SNAPSHOT_GUARD = """
    DROP TRIGGER external_message_snapshot ON conversations_message;
    CREATE TRIGGER external_message_snapshot BEFORE UPDATE ON conversations_message
    FOR EACH ROW %s EXECUTE FUNCTION chatballs.external_message_snapshot();
"""

# Preserve the original guard except for the first complete, overdue erasure.
# IS NOT TRUE also keeps the guard in force for any unknown/NULL comparison.
UNLESS_PURGING = """
    WHEN ((
        OLD.content_cleared_at IS NULL AND NEW.content_cleared_at IS NOT NULL
        AND OLD.hidden_since <= statement_timestamp() - interval '720 hours'
        AND OLD.hidden_since <= NEW.content_cleared_at - interval '720 hours'
        AND NEW.kind = OLD.kind AND NEW.format_version = OLD.format_version
        AND NEW.delivery_representation = OLD.delivery_representation
        AND NEW.text = '' AND NEW.content_html = '' AND NEW.transcript = ''
        AND NEW.presentation = '{}'::jsonb AND NEW.template_snapshot = '{}'::jsonb
        AND NEW.system_params = '{}'::jsonb
        AND NEW.attachment = '' AND NEW.attachment_name = '' AND NEW.attachment_content_type = ''
        AND NEW.attachment_size = 0 AND NEW.audio = '' AND NEW.audio_content_type = ''
        AND NEW.duration_seconds = 0
    ) IS NOT TRUE)
"""


class Migration(migrations.Migration):
    dependencies = [
        ("platform", "0005_pilot_operator_state"),
        ("tenancy", "0087_external_message_snapshot_guard"),
        ("conversations", "0052_message_content_cleared_at_message_hidden_since"),
    ]
    operations = [
        migrations.CreateModel(
            name="HistoryWindowChange",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("changed_at", models.DateTimeField()),
                ("window_start", models.DateTimeField()),
                ("organization", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,
                                                    to="identity.organization")),
            ],
        ),
        migrations.RunSQL(SNAPSHOT_GUARD % UNLESS_PURGING, reverse_sql=SNAPSHOT_GUARD % ""),
        migrations.RunSQL("""
            ALTER TABLE platform_historywindowchange OWNER TO chatballs_schema;
            ALTER TABLE platform_historywindowchange ENABLE ROW LEVEL SECURITY;
            ALTER TABLE platform_historywindowchange FORCE ROW LEVEL SECURITY;
            REVOKE ALL ON platform_historywindowchange FROM PUBLIC, chatballs_runtime_app, chatballs_runtime_platform;
            GRANT INSERT, SELECT (id) ON platform_historywindowchange TO chatballs_runtime_platform;
            GRANT USAGE ON SEQUENCE platform_historywindowchange_id_seq TO chatballs_runtime_platform;
            GRANT SELECT, DELETE ON platform_historywindowchange TO chatballs_runtime_app;
            CREATE POLICY window_change_tenant ON platform_historywindowchange
                TO chatballs_runtime_platform, chatballs_runtime_app
                USING (organization_id = chatballs.current_organization_id())
                WITH CHECK (organization_id = chatballs.current_organization_id());
            CREATE POLICY window_change_schema ON platform_historywindowchange
                TO chatballs_schema USING (true) WITH CHECK (true);
        """, reverse_sql="""
            LOCK TABLE platform_historywindowchange IN ACCESS EXCLUSIVE MODE;
            DO $$
            BEGIN
                IF EXISTS (SELECT FROM platform_historywindowchange) THEN
                    RAISE EXCEPTION 'Process pending history window changes before rollback';
                END IF;
            END $$;
        """),
    ]
