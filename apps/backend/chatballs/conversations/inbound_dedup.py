"""Mailbox/provider-scoped inbox deduplication using PostgreSQL uniqueness."""

import hashlib
import json

from django.db import IntegrityError, transaction
from rest_framework.exceptions import APIException

from chatballs.events.models import EventOwnership, InboxEvent
from chatballs.i18n import t
from chatballs.tenancy.context import TenantContext


class InboundConflict(APIException):
    status_code = 409


def already_processed_inbound(context, source, inbound):
    fingerprint = None
    if source.startswith("web:") and inbound.external_id.startswith("webchat:"):
        fingerprint = widget_fingerprint(inbound)
    return _already_processed(context, source, inbound.external_id, inbound.text, fingerprint=fingerprint)


def widget_fingerprint(inbound):
    def digest(data):
        return hashlib.sha256(data).hexdigest()

    fields = [inbound.text, inbound.reply_to_id, inbound.voice_mime, inbound.voice_duration, digest(inbound.voice_content),
              [(f.name, f.content_type, digest(f.content)) for f in inbound.files]]
    return "v2:" + digest(json.dumps(fields, ensure_ascii=False).encode())


def _already_processed(context: TenantContext, source: str, external_id: str, text: str, *, fingerprint=None) -> bool:
    """Отметить сообщение обработанным; True — оно уже приходило.

    Вставка идёт своей точкой сохранения. Вызывают эту функцию изнутри
    транзакции (воркер держит ``tenant_atomic`` на весь цикл поллинга), а
    IntegrityError в Postgres обрывает транзакцию целиком: без savepoint
    первый же повтор сообщения ронял не дедупликацию, а весь цикл — со всеми
    остальными подключениями организации.
    """
    payload_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()[:32]
    try:
        with transaction.atomic():
            InboxEvent.objects.create(
                source=source,
                external_event_id=external_id,
                payload_hash=fingerprint or payload_hash,
                ownership=EventOwnership.TENANT,
                organization=context.organization,
            )
        return False
    except IntegrityError:
        if fingerprint:
            previous = InboxEvent.objects.filter(organization=context.organization, source=source,
                external_event_id=external_id).values_list("payload_hash", flat=True).first()
            if previous is None:
                raise
            if previous not in (fingerprint, payload_hash):
                raise InboundConflict(t("ai.assistance.key_conflict")) from None
        return True
