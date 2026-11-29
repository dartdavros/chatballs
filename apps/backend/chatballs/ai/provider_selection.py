"""Выбор LLM-провайдера агента (ADR-CHATBALLS-0042 §3).

Агент работает только через интеграцию организации (BYOK,
ADR-CHATBALLS-0034). Функция ничего не пишет:
возвращает разрешённую интеграцию и модель, вызывающий сервис ставит их на
агента в одной транзакции. Агент без интеграции — валидное состояние черновика;
активация без провайдера запрещена в set_agent_active.
"""

from dataclasses import dataclass

from django.core.exceptions import ValidationError

from chatballs.i18n import t
from chatballs.integrations.models import (
    PROVIDER_KIND,
    Integration,
    IntegrationKind,
    IntegrationProvider,
    IntegrationStatus,
)
from chatballs.tenancy.context import TenantContext

LLM_PROVIDERS = tuple(provider for provider, kind in PROVIDER_KIND.items() if kind == IntegrationKind.LLM_PROVIDER)


@dataclass(frozen=True, slots=True)
class ProviderSelection:
    model: str
    integration: Integration | None


def default_agent_provider(*, context: TenantContext) -> Integration | None:
    return Integration.objects.filter(
        organization_id=context.organization_id,
        kind=IntegrationKind.LLM_PROVIDER,
        provider=IntegrationProvider.CHATROUTER,
        is_active=True,
        status=IntegrationStatus.OK,
        config__default_model__isnull=False,
    ).exclude(config__default_model="").order_by("id").first()


def configure_agent_provider(
    *, context: TenantContext, integration_id: int | None
) -> ProviderSelection:
    if integration_id is None:
        return ProviderSelection("", None)
    try:
        integration = Integration.objects.get(
            id=integration_id,
            organization_id=context.organization_id,
            kind=IntegrationKind.LLM_PROVIDER,
            provider__in=LLM_PROVIDERS,
        )
    except (Integration.DoesNotExist, TypeError, ValueError) as error:
        raise ValidationError(
            {"providerIntegrationId": t("ai.unknown_provider_integration")}
        ) from error
    model = str(integration.config.get("default_model", "")).strip()
    if not model:
        raise ValidationError(
            {"providerIntegrationId": t("ai.integration_model_required")}
        )
    return ProviderSelection(model, integration)


def configure_agent_transcription(
    *, context: TenantContext, integration_id: int | None
) -> Integration | None:
    """Интеграция, которой агент расшифровывает голосовые.

    Пусто — расшифровка идёт к провайдеру ответов. Модель для неё живёт в самой
    интеграции («Модель расшифровки голосовых»), поэтому здесь проверяется
    только, что интеграция принадлежит организации и умеет быть провайдером.
    """
    if integration_id is None:
        return None
    try:
        return Integration.objects.get(
            id=integration_id,
            organization_id=context.organization_id,
            kind__in=[IntegrationKind.LLM_PROVIDER, IntegrationKind.SPEECH_PROVIDER],
            provider__in=[
                IntegrationProvider.OPENAI,
                IntegrationProvider.OPENROUTER,
                IntegrationProvider.CUSTOM,
                IntegrationProvider.DEMO,
                IntegrationProvider.YANDEX_SPEECHKIT,
            ],
        )
    except (Integration.DoesNotExist, TypeError, ValueError) as error:
        raise ValidationError(
            {"transcriptionIntegrationId": t("ai.unknown_provider_integration")}
        ) from error
