from django.conf import settings
from django.contrib.postgres.search import SearchQuery, SearchRank
from django.db.models import F, Q
from pgvector.django import CosineDistance

from chatballs.ai.agent_knowledge import (
    runtime_knowledge_for_agent,
    runtime_portal_articles_for_agent,
)
from chatballs.ai.invocation import embed_texts
from chatballs.ai.models import AIAgent, KnowledgeFragment
from chatballs.ai.provider.base import ProviderError
from chatballs.ai.pseudonymization import Pseudonymizer
from chatballs.ai.search_fields import knowledge_search_config


def _agent_fragments(agent: AIAgent):
    # Оба источника знаний агента живут в одной таблице фрагментов, поэтому
    # поиск остаётся одним запросом (ADR-CHATBALLS-0016).
    return KnowledgeFragment.objects.filter(
        Q(knowledge_id__in=runtime_knowledge_for_agent(agent).values("id"))
        | Q(portal_article_id__in=runtime_portal_articles_for_agent(agent).values("id"))
    ).select_related("knowledge", "portal_article__published_revision")


def lexical_search(agent: AIAgent, query: str, *, limit: int = 5) -> list[KnowledgeFragment]:
    if not query.strip():
        return []
    search_query = SearchQuery(query, search_type="websearch", config=knowledge_search_config())
    return list(
        _agent_fragments(agent)
        .filter(search_document=search_query)
        .annotate(rank=SearchRank(F("search_document"), search_query))
        .filter(rank__gt=0)
        .order_by("-rank", "pk")[:limit]
    )


def semantic_search(
    agent: AIAgent, query_vector: list[float], *, model: str | None = None, limit: int = 5
) -> list[KnowledgeFragment]:
    return list(
        _agent_fragments(agent)
        .filter(embedding__isnull=False, embedding_dimensions=len(query_vector),
                embedding_model=model if model is not None else settings.CHATBALLS_AI_EMBEDDING_MODEL)
        .exclude(embedding_model="")
        .order_by(CosineDistance("embedding", query_vector))[:limit]
    )


def merge_hits(
    agent: AIAgent,
    query: str,
    query_vector: list[float] | None,
    *,
    model: str | None = None,
    limit: int = 5,
) -> list[KnowledgeFragment]:
    """Оба поиска и их склейка — шаг в транзакции, без обращений наружу.

    Вектор считается отдельно (chatballs.ai.turn): поход за эмбеддингом — это
    сеть, и держать ради него транзакцию незачем. Без вектора остаётся
    лексический поиск: знания находятся хуже, но находятся.
    """
    semantic = semantic_search(agent, query_vector, model=model, limit=limit) if query_vector else []
    lexical = lexical_search(agent, query, limit=limit)
    seen = {fragment.id for fragment in semantic}
    merged = semantic + [fragment for fragment in lexical if fragment.id not in seen]
    return merged[:limit]


class KnowledgeRetriever:
    """Hybrid retriever: semantic (pgvector) primary, lexical (Postgres FTS) complementary."""

    def retrieve(
        self,
        *,
        agent: AIAgent,
        query: str,
        limit: int = 5,
        pseudonymizer: Pseudonymizer | None = None,
    ) -> list[KnowledgeFragment]:
        # Вопрос уходит в модель эмбеддингов под маской (SPEC-0022 R-1);
        # лексический поиск идёт по своей базе и ищет по исходному тексту.
        if pseudonymizer is None:
            pseudonymizer = Pseudonymizer()
        # Семантический поиск опционален: если провайдер не даёт эмбеддинги —
        # работаем на лексическом (Postgres FTS), не падая.
        try:
            results = embed_texts(
                channel=agent.channel,
                texts=[query],
                model=settings.CHATBALLS_AI_EMBEDDING_MODEL,
                purpose="retrieval_query",
                pseudonymizer=pseudonymizer,
            )
        except ProviderError:
            results = []
        result = results[0] if results else None
        return merge_hits(agent, query, result.vector if result else None,
                          model=result.model if result else None, limit=limit)
