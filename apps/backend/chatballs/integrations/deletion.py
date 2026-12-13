from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.utils import timezone

from chatballs.i18n import t
from chatballs.identity.operation_modes import lock_organization
from chatballs.integrations.adapters.files import discard_service_files
from chatballs.integrations.models import Integration, IntegrationProvider
from chatballs.tenancy.context import TenantContext
from chatballs.webchat.assets import discard_widget_asset_files, widget_asset_files


class IntegrationInUse(Exception):
    """Интеграция связана с агентом или каналом и не может быть удалена."""


def _remove_widget(context, integration):
    from chatballs.calls.lifecycle import finish_call
    from chatballs.calls.models import TERMINAL_CALL_STATUSES, CallSession, ParticipantSide
    from chatballs.conversations.lifecycle_services import close_conversation
    from chatballs.conversations.models import Conversation, LifecycleState
    from chatballs.support_portals.models import SupportPortal
    from chatballs.webchat.models import WebChatWidget

    organization_id = context.organization_id
    dialogs = Conversation.objects.filter(organization_id=organization_id, connection=integration)
    for dialog in dialogs.select_for_update().filter(lifecycle=LifecycleState.OPEN).order_by("pk"):
        close_conversation(context=context, conversation_id=dialog.pk)
    calls = CallSession.objects.filter(
        organization_id=organization_id, conversation__connection=integration,
    ).exclude(status__in=TERMINAL_CALL_STATUSES)
    for call_id in calls.order_by("pk").values_list("pk", flat=True):
        finish_call(call_session_id=call_id, side=ParticipantSide.STAFF)

    widgets = WebChatWidget.objects.filter(organization_id=organization_id, integration=integration)
    SupportPortal.objects.filter(organization_id=organization_id, widget__in=widgets).update(
        widget=None, widget_channel=None, updated_at=timezone.now(),
    )
    integration.web_sessions.all().delete()
    widgets.delete()
    integration.widget_assets.all().delete()
    channel = integration.channel
    if integration.identities.exists() or integration.conversations.exists():
        # A historical FK must still resolve, but must never become a usable entry point again.
        integration.retired_at = timezone.now()
        integration.channel = None
        integration.is_active = integration.suspended_by_subscription = False
        integration.config = {}
        integration.secret = integration.secret_headers = ""
        integration.save(update_fields=[
            "retired_at", "channel", "is_active", "suspended_by_subscription",
            "config", "secret", "secret_headers", "updated_at",
        ])
    else:
        integration.delete()
    if (channel and channel.code.startswith("connection-") and not channel.connections.exists()
            and not hasattr(channel, "ai_agent") and not channel.support_portal_widgets.exists()):
        channel.is_active = False
        channel.save(update_fields=["is_active", "updated_at"])


@transaction.atomic
def delete_integration(*, context: TenantContext, integration: Integration) -> None:
    if integration.organization_id != context.organization_id:
        raise ValidationError({"integration": t("settings.integration_other_organization")})
    if integration.provider == IntegrationProvider.WEB:
        lock_organization(context.organization_id)
        integration = Integration.objects.select_for_update().get(
            pk=integration.pk, organization_id=context.organization_id,
        )
    asset_files = widget_asset_files(integration)
    try:
        if integration.provider == IntegrationProvider.WEB:
            _remove_widget(context, integration)
        else:
            discard_service_files(context=context, integration=integration)
            integration.delete()
    except ProtectedError as error:
        raise IntegrationInUse(t("settings.integration_in_use")) from error
    discard_widget_asset_files(context=context, files=asset_files)
