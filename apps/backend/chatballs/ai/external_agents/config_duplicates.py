"""Identify redundant setup records without altering installation data."""

import logging
from collections import defaultdict
from urllib.parse import urlsplit

from django.db.models import Exists, OuterRef

from chatballs.ai.external_agents.adapter import PROFILE, clean_address
from chatballs.ai.external_agents.config_models import ExternalAgentBinding, ExternalAgentConnection
from chatballs.ai.external_agents.receipt_models import ExternalAgentTombstone
from chatballs.ai.external_agents.session_models import ExternalAgentSession
from chatballs.integrations.service_connections.binding import load_credentials

logger = logging.getLogger(__name__)


def address_key(address):
    try:
        parsed = urlsplit(clean_address(address))
        port = parsed.port if parsed.port is not None else 443
        return (parsed.hostname.lower(), port, parsed.path) if port else None
    except ValueError:
        return None


def key_for(row):
    return address_key(row.integration.service_settings.settings.get("base_url"))


def rows_for(organization):
    return ExternalAgentConnection.objects.filter(organization=organization).select_related(
        "integration__service_settings",
    ).annotate(
        has_binding=Exists(ExternalAgentBinding.objects.filter(connection_id=OuterRef("pk"))),
        has_session=Exists(ExternalAgentSession.objects.filter(connection_id=OuterRef("pk"))),
        has_receipt=Exists(ExternalAgentTombstone.objects.filter(connection_id=OuterRef("pk"))),
    ).order_by("pk")


def outbound_token(row):
    service = row.integration.service_settings
    if (service.adapter_key, service.adapter_version, service.auth_method) == (PROFILE, 1, "bearer"):
        return load_credentials(service).get("token")
    return None


def canonical_connection(rows):
    if len(rows) == 1:
        return rows[0]
    used = [row for row in rows if row.has_binding or row.has_session or row.has_receipt]
    if len(used) == 1:
        token = outbound_token(used[0])
        if token and all(outbound_token(row) == token for row in rows):
            return used[0]
    if rows:
        organization_id = rows[0].organization_id
        identifiers = [row.pk for row in rows]
        logger.warning("Ambiguous external agent connections for organization %s: %s",
                       organization_id, identifiers, extra={"organization_id": organization_id, "connection_ids": identifiers})
    return None


def visible_connections(organization):
    groups = defaultdict(list)
    for row in rows_for(organization):
        groups[key_for(row) or row.pk].append(row)
    visible = []
    for group in groups.values():
        canonical = canonical_connection(group)
        visible.extend([canonical] if canonical else group)
    return sorted(visible, key=lambda row: row.pk)
