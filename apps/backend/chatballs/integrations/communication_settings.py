"""Communication feature matrix shared by HTTP and native settings actions."""

from django.conf import settings
from django.db import transaction
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from chatballs.calls.queue_policy import (
    call_queue_policy,
    routable_groups,
    stored_call_queue,
    validated_call_queue,
)
from chatballs.i18n import t
from chatballs.identity.audit import record_audit_event
from chatballs.identity.group_models import EmployeeGroup
from chatballs.identity.operation_modes import lock_organization
from chatballs.identity.policy import has_capability_any_scope
from chatballs.integrations.features import CALL_PROVIDERS, features_payload, supports_calls
from chatballs.integrations.models import Integration, IntegrationKind
from chatballs.platform.terms_access import feature_enabled


def _item(integration: Integration) -> dict[str, object]:
    return {
        "id": integration.id,
        "name": integration.name,
        "provider": integration.provider,
        "isActive": integration.is_active,
        "agentName": integration.channel.name if hasattr(integration.channel, "ai_agent") else "",
        "supportsCalls": supports_calls(integration),
        "callQueue": call_queue_policy(integration).payload() if integration.provider == "WEB" else None,
        "queueGroupIds": list(routable_groups(integration).values_list("id", flat=True)) if integration.provider == "WEB" else [],
        **features_payload(integration),
    }


def _entry_points(organization):
    rows = Integration.objects.filter(organization=organization, kind=IntegrationKind.MESSENGER)
    if settings.CHATBALLS_DELIVERY_MODE == "CLOUD":
        rows = rows.filter(provider__in=CALL_PROVIDERS, is_active=True).exclude(
            config__contains={"purpose": "notifications"},
        )
    return rows.select_related("channel__ai_agent").order_by("channel__name", "provider", "name", "id")


def read_communication(context):
    if not has_capability_any_scope(context.membership, "settings.view"):
        raise PermissionDenied()
    return _payload(context.organization)


def _payload(organization):
    return {
        "items": [_item(i) for i in _entry_points(organization)],
        "groups": list(EmployeeGroup.objects.filter(organization=organization).values("id", "name"))
        if feature_enabled(organization.pk, "group_queues") else [],
    }


@transaction.atomic
def update_communication(context, body, *, request=None):
    if not has_capability_any_scope(context.membership, "company.manage"):
        raise PermissionDenied()
    organization = context.organization
    items = body.get("items")
    if not isinstance(items, list):
        raise ValidationError({"detail": t("settings.items_list_expected")})
    lock_organization(organization.pk)
    by_id = {i.id: i for i in _entry_points(organization)}
    changed: list[dict[str, object]] = []
    calls_changed = set()
    for raw in items:
        if not isinstance(raw, dict):
            continue
        integration = by_id.get(raw.get("id"))
        if integration is None:
            raise NotFound({"detail": t("settings.entry_point_not_found")})
        fields: list[str] = []
        audit_changes = {}
        for key, attr in (
            ("voiceMessages", "voice_messages_enabled"),
            ("audioCalls", "audio_calls_enabled"),
            ("videoCalls", "video_calls_enabled"),
        ):
            if key in raw:
                if type(raw[key]) is not bool:
                    raise ValidationError({"detail": t("api.boolean_required")})
                setattr(integration, attr, raw[key])
                fields.append(attr)
                audit_changes[key] = raw[key]
                if key in ("audioCalls", "videoCalls"):
                    calls_changed.add(integration.id)
        if "callQueue" in raw:
            if integration.provider != "WEB":
                raise ValidationError({"detail": t("calls.queue_unsupported")})
            queue = validated_call_queue(raw["callQueue"], organization.pk)
            allowed = set(routable_groups(integration).values_list("id", flat=True))
            if set(queue["groupIds"]) - allowed:
                raise ValidationError({"detail": t("calls.queue_invalid_groups")})
            integration.config = {**integration.config, "callQueue": stored_call_queue(integration, queue)}
            fields.append("config")
            audit_changes["callQueue"] = queue
        if fields:
            if integration.provider == "WEB" and "voiceMessages" in raw:
                from chatballs.webchat.recording_configuration import recording_settings

                if recording_settings(integration)["microphoneMode"] != "dictation":
                    integration.config = {**integration.config,
                        "microphoneMode": "voice_message" if integration.voice_messages_enabled else "off"}
                    if "config" not in fields:
                        fields.append("config")
            integration.save(update_fields=[*fields, "updated_at"])
            changed.append({"id": integration.id, **audit_changes})
    if calls_changed:
        from chatballs.calls.entry_point_settings import cancel_disabled_invites

        for integration_id in sorted(calls_changed):
            cancel_disabled_invites(by_id[integration_id])
    if changed:
        record_audit_event(
            action="administration.communication_updated",
            actor=context.actor_user,
            organization=organization,
            object_type="Integration",
            object_id=",".join(str(c["id"]) for c in changed),
            payload={"items": changed},
            request=request,
        )
    return _payload(organization)
