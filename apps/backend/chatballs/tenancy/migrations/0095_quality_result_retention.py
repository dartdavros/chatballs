"""Erase AI prose derived from purged messages, preserving scores and evidence IDs."""
import hashlib
import json

from django.db import migrations


REDACT = """
CREATE FUNCTION chatballs.redact_quality_result(result jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(result->'conclusions') = 'array' THEN jsonb_set(result, '{conclusions}', (
        SELECT coalesce(jsonb_agg(entry || '{"explanation":"","recommendations":[]}'::jsonb ORDER BY n), '[]'::jsonb)
        FROM jsonb_array_elements(result->'conclusions') WITH ORDINALITY AS rows(entry, n)
    )) ELSE result END
$$;
DROP TRIGGER quality_result_immutable ON conversations_qualityresult;
"""

INSTALL = """
CREATE TRIGGER quality_result_delete BEFORE DELETE ON conversations_qualityresult
FOR EACH ROW EXECUTE FUNCTION chatballs.quality_immutable();
CREATE TRIGGER quality_result_immutable BEFORE UPDATE ON conversations_qualityresult
FOR EACH ROW WHEN (NOT (
    pg_trigger_depth() > 0 AND NEW.data IS DISTINCT FROM OLD.data
    AND NEW.data = chatballs.redact_quality_result(OLD.data)
    AND (to_jsonb(NEW) - 'data') = (to_jsonb(OLD) - 'data')
)) EXECUTE FUNCTION chatballs.quality_immutable();
CREATE FUNCTION chatballs.redact_quality_job_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE conversations_qualityresult SET data = chatballs.redact_quality_result(data)
    WHERE job_id = NEW.id AND organization_id = NEW.organization_id
      AND data IS DISTINCT FROM chatballs.redact_quality_result(data);
    RETURN NULL;
END;
$$;
CREATE TRIGGER quality_job_result_retention AFTER UPDATE OF history_snapshot ON conversations_qualityjob
FOR EACH ROW WHEN (OLD.history_snapshot IS DISTINCT FROM NEW.history_snapshot)
EXECUTE FUNCTION chatballs.redact_quality_job_result();
"""


def backfill(apps, schema_editor):
    with schema_editor.connection.cursor() as select, schema_editor.connection.cursor() as update:
        last = 0
        while True:
            select.execute("""
                SELECT j.id, j.history_snapshot::text, j.history_revision
                FROM conversations_qualityjob j JOIN conversations_qualityresult r ON r.job_id = j.id
                WHERE j.id > %s AND r.data ? 'conclusions' AND EXISTS (
                    SELECT FROM conversations_message m WHERE m.organization_id = j.organization_id
                    AND m.conversation_id = j.conversation_id AND m.content_cleared_at IS NOT NULL)
                ORDER BY j.id LIMIT 100
            """, [last])
            rows = select.fetchall()
            if not rows:
                return
            for job_id, raw, revision in rows:
                content = json.dumps(json.loads(raw), sort_keys=True, ensure_ascii=False, separators=(",", ":"))
                if hashlib.sha256(content.encode()).hexdigest() != revision:
                    update.execute("""UPDATE conversations_qualityresult SET data=chatballs.redact_quality_result(data)
                                      WHERE job_id=%s""", [job_id])
            last = rows[-1][0]


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0094_quality_history_retention")]
    operations = [
        migrations.RunSQL(REDACT, """
            CREATE TRIGGER quality_result_immutable BEFORE UPDATE OR DELETE ON conversations_qualityresult
            FOR EACH ROW EXECUTE FUNCTION chatballs.quality_immutable();
            DROP FUNCTION chatballs.redact_quality_result(jsonb);
        """),
        migrations.RunPython(backfill, migrations.RunPython.noop),
        migrations.RunSQL(INSTALL, """
            DROP TRIGGER quality_job_result_retention ON conversations_qualityjob;
            DROP FUNCTION chatballs.redact_quality_job_result();
            DROP TRIGGER quality_result_delete ON conversations_qualityresult;
            DROP TRIGGER quality_result_immutable ON conversations_qualityresult;
        """),
    ]
