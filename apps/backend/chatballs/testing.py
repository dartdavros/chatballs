from __future__ import annotations

from rest_framework.test import APIClient

from chatballs.identity.models import HumanUser, Organization, OrganizationMembership
from chatballs.tenancy.context import TenantActorKind, TenantContext


def tenant_context_for(
    user: HumanUser,
    organization: Organization | None = None,
) -> TenantContext:
    memberships = OrganizationMembership.objects.select_related("organization", "user").filter(
        user=user,
        blocked_at__isnull=True,
    )
    if organization is not None:
        memberships = memberships.filter(organization=organization)
    return TenantContext.for_membership(memberships.get())


def system_tenant_context(organization: Organization) -> TenantContext:
    return TenantContext.for_resource(organization, actor_kind=TenantActorKind.SYSTEM)


def run_pending_ai_turns() -> int:
    """Прогнать поставленные ходы AI и вернуть их число.

    Ход считается ролью событий воркера, которой в тестах нет: приём ставит
    заявку, а вызвать её должен сам тест — так же, как он это делает с
    приглашениями на звонок и письмами.
    """
    from chatballs.conversations.ai_turn import AI_TURN_REQUESTED
    from chatballs.events.handlers import dispatch
    from chatballs.events.models import OutboxEvent, OutboxStatus

    events = list(
        OutboxEvent.objects.filter(
            event_type=AI_TURN_REQUESTED, status=OutboxStatus.PENDING
        ).order_by("created_at")
    )
    for event in events:
        dispatch(event)
        event.status = OutboxStatus.PROCESSED
        event.save(update_fields=["status"])
    return len(events)


def create_chat_provider(organization):
    from chatballs.integrations.models import Integration, IntegrationKind, IntegrationProvider

    return Integration.objects.create(
        organization=organization, name="Test provider", kind=IntegrationKind.LLM_PROVIDER,
        provider=IntegrationProvider.DEMO, secret="test-provider",
    )


def ai_answer(text: str):
    """Подменить ответ модели в ходе AI (контекст-менеджер)."""
    from unittest import mock

    from chatballs.ai.provider.base import ChatResult
    from chatballs.ai.turn import TurnAnswer

    return mock.patch(
        "chatballs.conversations.ai_turn.run_turn_chat",
        return_value=TurnAnswer(
            result=ChatResult(text=text, model="test", prompt_tokens=1, completion_tokens=1)
        ),
    )


def ai_failure(message: str = "provider is down"):
    """Подменить ход AI отказом провайдера (контекст-менеджер)."""
    from unittest import mock

    from chatballs.ai.provider.base import ProviderError
    from chatballs.ai.turn import TurnAnswer

    return mock.patch(
        "chatballs.conversations.ai_turn.run_turn_chat",
        return_value=TurnAnswer(error=ProviderError(message)),
    )


class TenantAPIClient(APIClient):
    """Test client that turns legacy test literals into the C03 tenant route.

    Production URL resolution is untouched. New tenancy tests call canonical URLs
    directly and assert that the old runtime routes return 404.
    """

    tenant_namespaces = {
        "access-profiles",
        "agents",
        "ai",
        "calls",
        "channels",
        "company",
        "conversations",
        "employees",
        "integrations",
        "notifications",
        "support",
    }
    public_prefixes = (
        "/api/v1/ai/files/",
        "/api/v1/calls/access/",
        "/api/v1/calls/invites/",
        "/api/v1/support/sessions/",
        "/api/v1/help/",
    )

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self._tenant_user = None
        self.organization_public_id = None

    def force_authenticate(self, user=None, token=None) -> None:
        self._tenant_user = user
        if user is not None:
            # Tenant middleware runs before DRF's force-auth hook, so test
            # requests also need Django's authenticated session available.
            super().force_login(user)
        super().force_authenticate(user=user, token=token)

    def login(self, **credentials) -> bool:
        authenticated = super().login(**credentials)
        if authenticated:
            email = credentials.get("email") or credentials.get("username")
            self._tenant_user = HumanUser.objects.filter(email=email).first()
        return authenticated

    def force_login(self, user, backend=None) -> None:
        self._tenant_user = user
        super().force_login(user, backend=backend)

    def logout(self) -> None:
        self._tenant_user = None
        super().logout()

    def set_tenant(self, organization) -> None:
        self.organization_public_id = organization.public_id

    def generic(self, method, path, data="", content_type="application/octet-stream", secure=False, **extra):
        path = self._organization_path(path)
        return super().generic(method, path, data, content_type, secure, **extra)

    def _organization_path(self, path: str) -> str:
        if not path.startswith("/api/v1/") or path.startswith("/api/v1/organizations/"):
            return path
        if any(path.startswith(prefix) for prefix in self.public_prefixes):
            return path
        namespace = path[len("/api/v1/") :].split("/", 1)[0]
        if namespace not in self.tenant_namespaces:
            return path
        public_id = self.organization_public_id
        if public_id is None and self._tenant_user is not None:
            values = list(
                self._tenant_user.memberships.filter(blocked_at__isnull=True).values_list(
                    "organization__public_id", flat=True
                )[:2]
            )
            public_id = values[0] if len(values) == 1 else None
        if public_id is None:
            return path
        return f"/api/v1/organizations/{public_id}{path[len('/api/v1') :]}"
