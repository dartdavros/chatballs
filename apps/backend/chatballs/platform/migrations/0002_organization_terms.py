import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("platform", "0001_initial"),
        ("tenancy", "0093_call_offer_guards"),
    ]

    operations = [
        migrations.CreateModel(
            name="OrganizationTerms",
            fields=[
                ("organization", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE,
                    primary_key=True, serialize=False, to="identity.organization")),
                ("version", models.PositiveBigIntegerField()),
                ("snapshot", models.JSONField()),
                ("applied_at", models.DateTimeField(auto_now=True)),
            ],
        ),
        migrations.RunSQL("""
            ALTER TABLE platform_organizationterms OWNER TO chatballs_schema;
            ALTER TABLE platform_organizationterms ENABLE ROW LEVEL SECURITY;
            ALTER TABLE platform_organizationterms FORCE ROW LEVEL SECURITY;
            REVOKE ALL ON platform_organizationterms FROM PUBLIC, chatballs_runtime_app, chatballs_runtime_platform;
            GRANT SELECT ON platform_organizationterms TO chatballs_runtime_app;
            GRANT SELECT, INSERT, UPDATE ON platform_organizationterms TO chatballs_runtime_platform;
            CREATE POLICY terms_tenant ON platform_organizationterms TO chatballs_runtime_app, chatballs_runtime_platform
                USING (organization_id = chatballs.current_organization_id())
                WITH CHECK (organization_id = chatballs.current_organization_id());
            CREATE POLICY terms_schema ON platform_organizationterms TO chatballs_schema
                USING (true) WITH CHECK (true);
        """, reverse_sql=migrations.RunSQL.noop),
    ]
