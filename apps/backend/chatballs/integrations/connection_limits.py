from django.conf import settings

from chatballs.integrations.models import Integration, IntegrationKind
from chatballs.platform.terms_access import require_resource_capacity


def check_connection_limit(integration, previous_config=None):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD" or integration.kind != IntegrationKind.MESSENGER:
        return
    if integration.config.get("purpose") == "notifications":
        return
    if previous_config is not None and previous_config.get("purpose") != "notifications":
        return
    connections = Integration.objects.filter(
        organization_id=integration.organization_id, provider=integration.provider
    ).exclude(config__contains={"purpose": "notifications"})
    require_resource_capacity(integration.organization_id, "connections_per_type", connections)
