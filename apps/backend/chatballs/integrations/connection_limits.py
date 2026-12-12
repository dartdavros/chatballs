from django.conf import settings

from chatballs.integrations.models import IntegrationKind
from chatballs.integrations.subscription_selection import workspace_connections
from chatballs.platform.terms_access import require_resource_capacity


def check_connection_limit(integration, previous_config=None, *, was_active=None):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" or integration.kind != IntegrationKind.MESSENGER:
        return
    if integration.config.get("purpose") == "notifications":
        return
    connections = workspace_connections(integration.organization_id).filter(provider=integration.provider)
    if previous_config is not None and previous_config.get("purpose") != "notifications":
        if was_active or not integration.is_active:
            return
        # A manually disabled connection was not among the active candidates
        # when the plan changed. It must not bypass the new provider limit.
        connections = connections.filter(is_active=True).exclude(pk=integration.pk)
    require_resource_capacity(integration.organization_id, "connections_per_type", connections)
