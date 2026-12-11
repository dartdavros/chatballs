from django.contrib.postgres.search import SearchVector, SearchVectorField
from django.db import models


def knowledge_search_config():
    return models.Func(function="chatballs.knowledge_search_config", output_field=models.TextField())


def indexed_content():
    return models.GeneratedField(expression=SearchVector("content", config=knowledge_search_config()),
                                 output_field=SearchVectorField(), db_persist=True)


def vector_dimensions():
    return models.GeneratedField(expression=models.Func("embedding", function="vector_dims"),
                                 output_field=models.IntegerField(), db_persist=True, null=True)
