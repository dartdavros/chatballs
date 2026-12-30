from django.conf import settings

from chatballs.ai.chunking import chunk_text
from chatballs.ai.invocation import embed_texts
from chatballs.ai.models import Knowledge, KnowledgeAttachment, KnowledgeFragment
from chatballs.ai.provider.base import ProviderError

_EMBEDDING_BATCH_CHARS = 3_000


def _embedding_channels(organization) -> list:
    """Каналы агентов с явно выбранным провайдером.

    Провайдер в текущей модели принадлежит агенту, а не организации. Для
    общего индекса знаний используем канал агента только как источник
    настроек уже выбранного владельцем провайдера; маршрутизация ответов
    агентов при этом не меняется.
    """
    from chatballs.ai.agent_models import AIAgent

    agents = (
        AIAgent.objects.filter(
            organization=organization,
            provider_integration__isnull=False,
            channel__is_active=True,
        )
        .select_related("channel")
        .order_by("id")
    )
    return [agent.channel for agent in agents]


def _embedding_batches(chunks: list[str]):
    """Разбивает чанки на запросы, помещающиеся в лимит провайдера."""
    batch: list[str] = []
    size = 0
    for chunk in chunks:
        extra = len(chunk) + 2
        if batch and size + extra > _EMBEDDING_BATCH_CHARS:
            yield batch
            batch = []
            size = 0
        batch.append(chunk)
        size += extra
    if batch:
        yield batch


def _embed_chunks(*, organization, chunks: list[str]) -> list:
    """Получить эмбеддинги через настроенного агента; иначе — лексический поиск."""
    channels = _embedding_channels(organization)
    if not channels:
        # В тестовом окружении провайдер может не требовать канала.
        try:
            return embed_texts(
                organization=organization,
                texts=chunks,
                model=settings.CHATBALLS_AI_EMBEDDING_MODEL,
                purpose="knowledge_index",
            )
        except ProviderError:
            return []

    for channel in channels:
        embeddings = []
        try:
            for batch in _embedding_batches(chunks):
                result = embed_texts(
                    channel=channel,
                    texts=batch,
                    model=settings.CHATBALLS_AI_EMBEDDING_MODEL,
                    purpose="knowledge_index",
                )
                if len(result) != len(batch):
                    embeddings = []
                    break
                embeddings.extend(result)
        except ProviderError:
            embeddings = []
        if len(embeddings) == len(chunks):
            return embeddings
    return []


def _store_fragments(*, organization, chunks: list[str], **source) -> list[KnowledgeFragment]:
    """Сохранить чанки одного источника (+ эмбеддинги, если провайдер их даёт).
    Без эмбеддингов фрагменты всё равно пишутся: остаётся лексический поиск
    (Postgres FTS)."""
    if not chunks:
        return []
    embeddings = _embed_chunks(organization=organization, chunks=chunks)
    # A partial response cannot be associated reliably with the input batch.
    # Keep every text chunk available for lexical retrieval.
    results = embeddings if len(embeddings) == len(chunks) else [None] * len(chunks)
    fragments = [
        KnowledgeFragment(
            organization=organization,
            chunk_index=index,
            content=chunk,
            embedding=result.vector if result else None,
            embedding_model=result.model if result else "",
            **source,
        )
        for index, (chunk, result) in enumerate(zip(chunks, results, strict=True))
    ]
    return KnowledgeFragment.objects.bulk_create(fragments)


def reindex_knowledge(knowledge: Knowledge) -> list[KnowledgeFragment]:
    """Rebuild fragments for a knowledge item (ADR-CHATBALLS-0016/0023): content plus
    extracted text of its attachments."""
    KnowledgeFragment.objects.filter(knowledge=knowledge).delete()
    sources = [knowledge.content]
    # Явный запрос вместо knowledge.attachments.all(): related manager может
    # держать устаревший prefetch-кэш (например, только что удалённое вложение).
    for attachment in KnowledgeAttachment.objects.filter(knowledge=knowledge).exclude(extracted_text=""):
        sources.append(f"Файл {attachment.original_name}:\n{attachment.extracted_text}")
    chunks = [chunk for source in sources for chunk in chunk_text(source)]
    return _store_fragments(
        organization=knowledge.organization,
        chunks=chunks,
        knowledge=knowledge,
    )


def reindex_portal_article(article) -> list[KnowledgeFragment]:
    """Rebuild fragments for a support portal article.

    Индексируется только опубликованная ревизия: агент отвечает тем же
    текстом, который клиент видит в Help Center. У черновика и архива
    фрагментов нет, поэтому в выдачу они не попадают.
    """
    from chatballs.support_portals.statuses import ArticleStatus

    KnowledgeFragment.objects.filter(portal_article=article).delete()
    revision = article.published_revision
    if article.status != ArticleStatus.PUBLISHED or revision is None:
        return []
    heading = revision.title
    if revision.summary.strip():
        heading = f"{heading}\n\n{revision.summary.strip()}"
    chunks = chunk_text(f"{heading}\n\n{revision.content}")
    return _store_fragments(
        organization=article.organization,
        chunks=chunks,
        portal_article=article,
    )
