"""Erase only snapshot entries whose source message has already been purged."""
from django.db import migrations


FORWARD = """
CREATE FUNCTION chatballs.retained_quality_history(org bigint, dialog bigint, snapshot jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT coalesce(jsonb_agg(entry ORDER BY position), '[]'::jsonb)
    FROM jsonb_array_elements(snapshot) WITH ORDINALITY AS history(entry, position)
    WHERE NOT EXISTS (
        SELECT FROM conversations_message m WHERE m.organization_id = org AND m.conversation_id = dialog
        AND m.id = (entry->>'id')::bigint AND m.content_cleared_at IS NOT NULL
    )
$$;
DROP TRIGGER quality_job_snapshot ON conversations_qualityjob;
CREATE TRIGGER quality_job_insert BEFORE INSERT ON conversations_qualityjob
FOR EACH ROW EXECUTE FUNCTION chatballs.quality_job_guard();
CREATE TRIGGER quality_job_snapshot BEFORE UPDATE ON conversations_qualityjob
FOR EACH ROW WHEN (NOT (
    NEW.history_snapshot IS DISTINCT FROM OLD.history_snapshot
    AND (to_jsonb(NEW) - 'history_snapshot') = (to_jsonb(OLD) - 'history_snapshot')
    AND NEW.history_snapshot = chatballs.retained_quality_history(
        OLD.organization_id, OLD.conversation_id, OLD.history_snapshot)
)) EXECUTE FUNCTION chatballs.quality_job_guard();

CREATE FUNCTION chatballs.purge_quality_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE conversations_qualityjob
       SET history_snapshot = chatballs.retained_quality_history(organization_id, conversation_id, history_snapshot)
     WHERE organization_id = NEW.organization_id AND conversation_id = NEW.conversation_id
       AND history_snapshot @> jsonb_build_array(jsonb_build_object('id', NEW.id));
    RETURN NULL;
END;
$$;
CREATE TRIGGER quality_message_retention AFTER UPDATE OF content_cleared_at ON conversations_message
FOR EACH ROW WHEN (OLD.content_cleared_at IS NULL AND NEW.content_cleared_at IS NOT NULL)
EXECUTE FUNCTION chatballs.purge_quality_message();

UPDATE conversations_qualityjob j
   SET history_snapshot = chatballs.retained_quality_history(organization_id, conversation_id, history_snapshot)
 WHERE EXISTS (SELECT FROM conversations_message m WHERE m.organization_id = j.organization_id
               AND m.conversation_id = j.conversation_id AND m.content_cleared_at IS NOT NULL
               AND j.history_snapshot @> jsonb_build_array(jsonb_build_object('id', m.id)));
"""

REVERSE = """
DROP TRIGGER quality_message_retention ON conversations_message;
DROP FUNCTION chatballs.purge_quality_message();
DROP TRIGGER quality_job_snapshot ON conversations_qualityjob;
DROP TRIGGER quality_job_insert ON conversations_qualityjob;
CREATE TRIGGER quality_job_snapshot BEFORE INSERT OR UPDATE ON conversations_qualityjob
FOR EACH ROW EXECUTE FUNCTION chatballs.quality_job_guard();
DROP FUNCTION chatballs.retained_quality_history(bigint, bigint, jsonb);
"""


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0093_call_offer_guards"),
                    ("conversations", "0052_message_content_cleared_at_message_hidden_since")]
    operations = [migrations.RunSQL(FORWARD, REVERSE)]
