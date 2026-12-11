from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVector, SearchVectorField
from django.db import migrations, models


# Match the dictionary this installation used for its existing unqualified
# to_tsvector calls. Both indexed text and future queries use this exact config.
CONFIG = """
DO $install$
DECLARE dictionary text;
BEGIN
    SELECT format('%I.%I', n.nspname, c.cfgname) INTO STRICT dictionary
    FROM pg_ts_config c JOIN pg_namespace n ON n.oid=c.cfgnamespace
    WHERE c.oid=get_current_ts_config();
    EXECUTE format('CREATE FUNCTION chatballs.knowledge_search_config() RETURNS regconfig
                    LANGUAGE sql IMMUTABLE PARALLEL SAFE AS %L', format('SELECT %L::regconfig', dictionary));
END $install$;
"""


class Migration(migrations.Migration):
    dependencies = [("ai", "0040_agent_greeting"), ("tenancy", "0095_quality_result_retention")]

    operations = [
        migrations.RunSQL(CONFIG, "DROP FUNCTION chatballs.knowledge_search_config()"),
        migrations.AddField(model_name="knowledgefragment", name="embedding_model",
                            field=models.TextField(blank=True, default="", db_default="")),
        migrations.AddField(model_name="knowledgefragment", name="embedding_dimensions",
                            field=models.GeneratedField(expression=models.Func("embedding", function="vector_dims"),
                                  output_field=models.IntegerField(), db_persist=True, null=True)),
        migrations.AddField(model_name="knowledgefragment", name="search_document",
                            field=models.GeneratedField(expression=SearchVector("content", config=models.Func(
                                  function="chatballs.knowledge_search_config", output_field=models.TextField())),
                                  output_field=SearchVectorField(), db_persist=True)),
        migrations.AddIndex(model_name="knowledgefragment",
                            index=GinIndex(fields=["search_document"], name="knowledge_fragment_fts")),
    ]
