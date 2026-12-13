from itertools import groupby

from django.conf import settings
from django.db import connection
from django.db.models import Q

from chatballs.tenancy.database import tenant_atomic

from .models import Integration, IntegrationKind


def workspace_connections(organization_id):
    return Integration.objects.filter(
        organization_id=organization_id, kind=IntegrationKind.MESSENGER,
    ).exclude(config__contains={"purpose": "notifications"})


def _set_suspension(ids, suspended):
    rows = list(ids)
    if rows:
        # The existing revocation trigger also invalidates external-agent sessions.
        with connection.cursor() as cursor:
            cursor.execute("SELECT chatballs.set_connection_suspension(%s::bigint[], %s)", [rows, suspended])


def apply_connection_selection(organization_id, snapshot):
    """Caller owns the organization lock shared with connection mutations and ingress."""
    limit = snapshot["limits"]["connections_per_type"]
    selected = snapshot["selected"]["integrations"]
    connections = workspace_connections(organization_id).order_by()
    previously_suspended = connections.filter(suspended_by_subscription=True)
    if limit is None:
        _set_suspension(previously_suspended.values_list("pk", flat=True), False)
    else:
        candidates = connections.filter(Q(is_active=True) | Q(suspended_by_subscription=True))
        rows = list(candidates.order_by("provider", "id").values_list("provider", "id"))
        keep = set(selected or [])
        blocked = []
        for _, group in groupby(rows, key=lambda row: row[0]):
            ids = [row[1] for row in group]
            if len(ids) > limit:
                matched = [item for item in ids if item in keep]
                retained = set(matched[:limit])
                blocked.extend(item for item in ids if item not in retained)
        _set_suspension(candidates.filter(pk__in=blocked, is_active=True).values_list("pk", flat=True), True)
        _set_suspension(previously_suspended.exclude(pk__in=blocked).values_list("pk", flat=True), False)


def connection_suspended(connection):
    if connection.kind != IntegrationKind.MESSENGER:
        return False
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" and connection.provider != "WEB":
        return False
    with tenant_atomic(connection.organization_id):
        return not Integration.objects.filter(
            pk=connection.pk, organization_id=connection.organization_id, suspended_by_subscription=False,
        ).exists()
