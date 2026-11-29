"""Read-only compatibility checks, explicit rotation and revocation."""

import secrets

from django.utils import timezone

from chatballs.ai.external_agents.adapter import check_capabilities
from chatballs.ai.external_agents.config import audit, require_enabled
from chatballs.ai.external_agents.config_access import (
    connection_for,
    connection_payload,
    owner,
)
from chatballs.ai.external_agents.config_policy import invalid
from chatballs.identity.demo_seed.north_wind.executor_scope import (
    execution_enabled,
    is_local_executor,
)
from chatballs.integrations.adapters.transport import TransportError
from chatballs.integrations.service_connections.binding import load_credentials
from chatballs.tenancy.database import tenant_atomic


def _capability_signature(capabilities):
    return {
        **capabilities,
        **{key: frozenset(capabilities.get(key, ())) for key in ("versions", "contentTypes")},
        "directions": {key: frozenset(value) for key, value in capabilities.get("directions", {}).items()},
    }


def check_connection(context, connection_id):
    with tenant_atomic(context):
        organization = owner(context)
        row = connection_for(context, connection_id)
        if not execution_enabled(organization, row):
            require_enabled(organization)
        if not row.enabled:
            invalid()
        version = (organization.external_execution_version, row.revision)
        service = row.integration.service_settings
        address, credential = service.settings["base_url"], load_credentials(service)["token"]
    try:
        capabilities = check_capabilities(address, credential)
    except TransportError as error:
        with tenant_atomic(context):
            organization = owner(context)
            row = connection_for(context, connection_id, lock=True)
            if version == (organization.external_execution_version, row.revision):
                row.capabilities, row.checked_at = {}, None
                row.save(update_fields=["capabilities", "checked_at"])
                row.integration.status = "ERROR"
                row.integration.last_error_code = {"capabilities_access_denied": "access",
                    "incompatible_capabilities": "incompatible"}.get(error.code, "unavailable")
                row.integration.last_error = ""
                row.integration.last_checked_at = timezone.now()
                row.integration.save(update_fields=["status", "last_error_code", "last_error", "last_checked_at"])
        raise
    with tenant_atomic(context):
        organization = owner(context)
        row = connection_for(context, connection_id, lock=True)
        if not execution_enabled(organization, row):
            require_enabled(organization)
        if version != (organization.external_execution_version, row.revision):
            invalid()
        checked_at = timezone.now()
        # Refresh diagnostics without advancing the generation of an unchanged
        # authorization. A newly valid or changed capability set still fences old work.
        if row.checked_at is None or _capability_signature(row.capabilities) != _capability_signature(capabilities):
            row.capabilities, row.checked_at = capabilities, checked_at
            row.save(update_fields=["capabilities", "checked_at"])
            row.refresh_from_db()
        row.integration.status = "OK"
        row.integration.last_error_code = row.integration.last_error = ""
        row.integration.last_checked_at = checked_at
        row.integration.save(update_fields=["status", "last_error_code", "last_error", "last_checked_at"])
        audit(context, organization, "external.connection_checked", row.pk)
        return {"connection": connection_payload(row)}


def change_key(context, connection_id, *, revoke=False, only_if_missing=False):
    from chatballs.ai.external_agents.auth import key_hash

    with tenant_atomic(context):
        organization = owner(context)
        row = connection_for(context, connection_id, lock=True)
        if not revoke:
            require_enabled(organization)
            if is_local_executor(row):
                invalid()
            if only_if_missing and row.inbound_key_hash:
                return {"connection": connection_payload(row)}
        token = None if revoke else secrets.token_urlsafe(48)
        row.inbound_key_hash = None if token is None else key_hash(token)
        row.save(update_fields=["inbound_key_hash"])
        row.refresh_from_db()
        audit(context, organization, "external.key_revoked" if revoke else "external.key_rotated", row.pk)
        payload = {"connection": connection_payload(row)}
        if token:
            payload["incomingKey"] = token
        return payload
