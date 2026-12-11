from django.db import migrations, models
from django.utils import timezone

TABLE = "conversations_retainedmediadeletion"


class Migration(migrations.Migration):
    dependencies = [("conversations", "0052_message_content_cleared_at_message_hidden_since"),
                    ("tenancy", "0095_quality_result_retention")]

    operations = [
        migrations.CreateModel(
            name="RetainedMediaDeletion",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("object_key", models.CharField(max_length=512)),
                ("next_attempt_at", models.DateTimeField(default=timezone.now)),
                ("organization", models.ForeignKey(on_delete=models.PROTECT, to="identity.organization")),
            ],
            options={"indexes": [models.Index(fields=["organization", "next_attempt_at", "id"], name="retention_media_due")]},
        ),
        migrations.RunSQL(f"""
            ALTER TABLE {TABLE} OWNER TO chatballs_schema;
            ALTER TABLE {TABLE} ENABLE ROW LEVEL SECURITY;
            ALTER TABLE {TABLE} FORCE ROW LEVEL SECURITY;
            REVOKE ALL ON TABLE {TABLE} FROM PUBLIC;
            GRANT SELECT, INSERT, UPDATE, DELETE ON {TABLE} TO chatballs_runtime_app;
            GRANT USAGE, SELECT ON SEQUENCE {TABLE}_id_seq TO chatballs_runtime_app;
            CREATE POLICY chatballs_tenant_isolation ON {TABLE} FOR ALL TO chatballs_runtime_app
                USING (organization_id = chatballs.current_organization_id())
                WITH CHECK (organization_id = chatballs.current_organization_id());
            CREATE POLICY chatballs_schema_access ON {TABLE} FOR ALL TO chatballs_schema USING (true) WITH CHECK (true);
        """, migrations.RunSQL.noop),
    ]
