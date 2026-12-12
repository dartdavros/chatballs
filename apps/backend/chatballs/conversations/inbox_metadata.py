"""Счётчики и метки видимой страницы инбокса, без запросов для отдельных строк."""
from dataclasses import dataclass, field
from functools import lru_cache

from django.db import connections
from django.db.models import F

from chatballs.conversations.models import ConversationLabel, Message, MessageAuthor, SystemEvent


@dataclass
class PageMetadata:
    pending: dict[int, int] = field(default_factory=dict)
    labels: dict[int, list[dict]] = field(default_factory=dict)


@lru_cache(maxsize=2)
def _page_query(alias: str):
    # Только форма запроса и константы менеджера. Пользователь, организация
    # и персональные отметки чтения в кэш не попадают. RLS действует при исполнении.
    messages = Message.objects.order_by().values("conversation_id", "id", "author_type", "system_event")
    labels = ConversationLabel.objects.order_by().values(
        "id", "name", "color", thread_id=F("conversations__pk"),
    )
    # Берём условия из штатного менеджера сообщений, включая исключение
    # тестовых диалогов и подавленных доставок. В SQL вставляется только код ORM.
    message_sql, message_params = messages.query.get_compiler(using=alias).as_sql()
    label_sql, label_params = labels.query.get_compiler(using=alias).as_sql()
    # Ответы до отметки чтения уже не сдвинут границу. Метки присоединяются
    # после группировки, чтобы несколько меток не умножали число сообщений.
    sql = f"""
        WITH page AS (
            SELECT * FROM unnest(%s::bigint[], %s::bigint[]) AS p(conversation_id, seen)
        ), unread AS (
            SELECT m.conversation_id, m.id, m.author_type,
                   MAX(m.id) FILTER (WHERE m.author_type <> %s AND m.system_event <> %s)
                       OVER (PARTITION BY m.conversation_id) AS last_answer
            FROM ({message_sql}) AS m
            JOIN page AS p ON p.conversation_id = m.conversation_id
            WHERE m.id > p.seen
        ), counts AS (
            SELECT conversation_id, COUNT(*) AS pending
            FROM unread
            WHERE author_type = %s AND id > COALESCE(last_answer, 0)
            GROUP BY conversation_id
        )
        SELECT p.conversation_id, c.pending, l.id, l.name, l.color
        FROM page AS p
        LEFT JOIN counts AS c USING (conversation_id)
        LEFT JOIN ({label_sql}) AS l ON l.thread_id = p.conversation_id
        ORDER BY p.conversation_id, l.name
    """
    constants = (
        MessageAuthor.CONTACT, SystemEvent.SITE_FIELDS_UPDATED,
        *message_params, MessageAuthor.CONTACT, *label_params,
    )
    return sql, constants


def page_metadata(conversation_ids: list[int], read_map: dict[int, int]) -> PageMetadata:
    result = PageMetadata()
    if not conversation_ids:
        return result
    ids = list(dict.fromkeys(conversation_ids))
    reads = [read_map.get(pk, 0) for pk in ids]
    alias = Message.objects.db
    sql, constants = _page_query(alias)
    with connections[alias].cursor() as cursor:
        cursor.execute(sql, [ids, reads, *constants])
        for pk, count, label_id, name, color in cursor.fetchall():
            if count:
                result.pending[pk] = count
            if label_id is not None:
                result.labels.setdefault(pk, []).append({"id": label_id, "name": name, "color": color})
    return result
