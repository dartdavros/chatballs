from django.db import migrations


FORWARD = """
CREATE TABLE chatballs.outbox_consumer_admission (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    active_release uuid,
    draining_release uuid,
    CHECK (active_release IS DISTINCT FROM draining_release OR draining_release IS NULL)
);
ALTER TABLE chatballs.outbox_consumer_admission OWNER TO chatballs_schema;
INSERT INTO chatballs.outbox_consumer_admission DEFAULT VALUES;

CREATE FUNCTION chatballs.guard_outbox_consumer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
    gate chatballs.outbox_consumer_admission%ROWTYPE;
    consumer text := nullif(current_setting('chatballs.outbox_consumer_release', true), '');
BEGIN
    SELECT * INTO STRICT gate FROM chatballs.outbox_consumer_admission WHERE singleton FOR SHARE;
    IF gate.active_release::text IS DISTINCT FROM consumer OR (
        gate.draining_release IS NOT NULL AND NOT (
            OLD.status = 'PROCESSING' AND NEW.status IN ('PROCESSED', 'FAILED', 'DEAD_LETTER')
        )
    ) THEN
        RAISE EXCEPTION 'Outbox consumer is not admitted for this transition' USING ERRCODE = 'CB001';
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION chatballs.guard_outbox_consumer() OWNER TO chatballs_schema;
REVOKE ALL ON FUNCTION chatballs.guard_outbox_consumer() FROM PUBLIC;
CREATE TRIGGER outbox_consumer_admission BEFORE UPDATE OF status ON events_outboxevent
FOR EACH ROW EXECUTE FUNCTION chatballs.guard_outbox_consumer();
"""

REVERSE = """
DO $$ BEGIN
    IF EXISTS (SELECT FROM chatballs.outbox_consumer_admission
               WHERE active_release IS NOT NULL OR draining_release IS NOT NULL) THEN
        RAISE EXCEPTION 'Outbox consumer admission is in use';
    END IF;
END $$;
DROP TRIGGER outbox_consumer_admission ON events_outboxevent;
DROP FUNCTION chatballs.guard_outbox_consumer();
DROP TABLE chatballs.outbox_consumer_admission;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("events", "0004_inboxevent_organization_inboxevent_ownership_and_more"),
        ("tenancy", "0003_rls_policies"),
    ]
    operations = [migrations.RunSQL(FORWARD, REVERSE)]
