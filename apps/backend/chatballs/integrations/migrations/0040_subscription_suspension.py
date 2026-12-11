from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("integrations", "0039_integration_poll_failures")]
    operations = [
        migrations.AddField(
            model_name="integration", name="suspended_by_subscription",
            field=models.BooleanField(default=False, db_default=False, editable=False),
        ),
        migrations.RunSQL(
            """
            GRANT SELECT (id, organization_id, kind, provider, config, is_active, suspended_by_subscription)
                ON integrations_integration TO chatballs_runtime_platform;
            CREATE POLICY cloud_connection_selection ON integrations_integration
                FOR SELECT TO chatballs_runtime_platform
                USING (organization_id = chatballs.current_organization_id() AND kind = 'MESSENGER');

            CREATE FUNCTION chatballs.set_connection_suspension(ids bigint[], suspended boolean)
            RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
                UPDATE public.integrations_integration
                SET is_active = NOT suspended,
                    suspended_by_subscription = suspended,
                    poll_lease_owner = CASE WHEN suspended THEN '' ELSE poll_lease_owner END,
                    poll_lease_until = CASE WHEN suspended THEN NULL ELSE poll_lease_until END
                WHERE id = ANY(ids)
                    AND organization_id = chatballs.current_organization_id()
                    AND kind = 'MESSENGER'
                    AND config->>'purpose' IS DISTINCT FROM 'notifications'
                    AND ((suspended AND is_active) OR (NOT suspended AND suspended_by_subscription));
            $$;
            ALTER FUNCTION chatballs.set_connection_suspension(bigint[], boolean) OWNER TO chatballs_schema;
            REVOKE ALL ON FUNCTION chatballs.set_connection_suspension(bigint[], boolean) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION chatballs.set_connection_suspension(bigint[], boolean)
                TO chatballs_runtime_platform;
            """,
            """
            DROP FUNCTION chatballs.set_connection_suspension(bigint[], boolean);
            DROP POLICY cloud_connection_selection ON integrations_integration;
            REVOKE SELECT (id, organization_id, kind, provider, config, is_active, suspended_by_subscription)
                ON integrations_integration FROM chatballs_runtime_platform;
            """,
        ),
    ]
