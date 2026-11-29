from django.core.exceptions import ValidationError
from django.utils import timezone

from chatballs.i18n import t
from chatballs.integrations import checks
from chatballs.integrations.chatrouter_balance import read_balance
from chatballs.integrations.external_check import check_external_server
from chatballs.integrations.external_server import is_external_server
from chatballs.integrations.models import Integration, IntegrationProvider, IntegrationStatus
from chatballs.integrations.openai_urls import DEFAULT_OPENAI_BASE_URL, normalize_base_url
from chatballs.integrations.provider_presets import COMPATIBLE_PRESETS
from chatballs.integrations.runtime import advance_revision_after_successful_check
from chatballs.tenancy.context import TenantContext


def _check_openai(*, secret: str, base_url: str, proxy_url: str = "") -> checks.CheckResult:
    return checks.check_custom(secret=secret, base_url=base_url or DEFAULT_OPENAI_BASE_URL,
                               proxy_url=proxy_url)


_CHECKS = {
    IntegrationProvider.OPENAI: _check_openai,
    IntegrationProvider.OPENROUTER: checks.check_openrouter,
    IntegrationProvider.CUSTOM: checks.check_custom,
    IntegrationProvider.DEMO: checks.check_demo,
    IntegrationProvider.MAX: checks.check_max,
    IntegrationProvider.TELEGRAM: checks.check_telegram,
    IntegrationProvider.VK: checks.check_vk,
}


def check_chatrouter(integration: Integration) -> checks.CheckResult:
    base_url = normalize_base_url(
        integration.config.get("base_url") or COMPATIBLE_PRESETS[IntegrationProvider.CHATROUTER]
    )
    proxy_url = integration.config.get("proxy_url", "")
    ok, detail, meta = checks.check_custom(secret=integration.secret, base_url=base_url, proxy_url=proxy_url)
    if ok:
        meta["provider_balance"] = read_balance(base_url=base_url, secret=integration.secret, proxy_url=proxy_url)
    return ok, detail, meta


def _check_web(context: TenantContext, integration: Integration) -> tuple[bool, str, dict]:
    """Проверить конфигурацию собственного Web-виджета без внешнего API."""

    if integration.channel_id is None:
        return False, t("integrations.check_web_not_bound"), {}
    from chatballs.webchat.widgets import ensure_widget

    try:
        widget = ensure_widget(integration)
    except ValidationError as error:
        return False, "; ".join(error.messages), {}
    if widget is None:
        return False, t("integrations.check_web_no_config"), {}
    if not widget.allowed_origins:
        return False, t("integrations.check_web_no_origins"), {}
    return True, t("integrations.check_web_active", channel=integration.channel.name), {}


def test_integration(*, context: TenantContext, integration: Integration) -> Integration:
    if integration.organization_id != context.organization_id:
        raise ValidationError({"integration": t("settings.integration_other_organization")})
    if integration.provider == IntegrationProvider.ADAPTER:
        # Доступ к сервису проверяет его адаптер: service_connections.services.
        raise ValidationError({"integration": t("integrations.check_unsupported")})
    error_code = ""
    if integration.provider == IntegrationProvider.WEB:
        ok, detail, meta = _check_web(context, integration)
    elif is_external_server(integration.provider):
        ok, detail, error_code = check_external_server(integration)
        meta = {}
    elif integration.config.get("demoSeed"):
        from chatballs.identity.demo_seed.north_wind.mock_channels import is_available

        ok = is_available(context, integration)
        detail, meta = t("demo.reinstall_local_unavailable") if not ok else "", {}
    elif integration.provider == IntegrationProvider.EMAIL:
        ok, detail, meta = checks.check_email(
            secret=integration.secret,
            config=integration.config,
        )
    elif integration.provider == IntegrationProvider.CHATROUTER:
        ok, detail, meta = check_chatrouter(integration)
    elif integration.provider in COMPATIBLE_PRESETS:
        ok, detail, meta = checks.check_custom(
            secret=integration.secret,
            base_url=integration.config.get("base_url") or COMPATIBLE_PRESETS[integration.provider],
            proxy_url=integration.config.get("proxy_url", ""),
            native_anthropic=integration.provider == IntegrationProvider.ANTHROPIC,
        )
    else:
        check = _CHECKS.get(integration.provider)
        if check is None:
            ok, detail, meta = False, t("integrations.check_unsupported"), {}
        else:
            ok, detail, meta = check(
                secret=integration.secret,
                base_url=str(integration.config.get("base_url", "")),
                proxy_url=str(integration.config.get("proxy_url", "")),
            )
    return finish_integration_check(integration, (ok, detail, meta), error_code=error_code)


def finish_integration_check(
    integration: Integration, result: checks.CheckResult, *, error_code: str = "",
) -> Integration:
    ok, detail, meta = result
    integration.status = IntegrationStatus.OK if ok else IntegrationStatus.ERROR
    integration.last_error = "" if ok else detail
    integration.last_error_code = error_code
    integration.last_checked_at = timezone.now()
    update_fields = ["status", "last_error", "last_error_code", "last_checked_at", "updated_at"]
    if integration.provider == IntegrationProvider.CHATROUTER:
        integration.provider_balance = meta.get("provider_balance") if ok else None
        update_fields.append("provider_balance")
    if ok and advance_revision_after_successful_check(integration):
        # API и event-workers — разные процессы; ревизия инвалидирует их breaker.
        update_fields.append("runtime_revision")
    if ok and meta:
        config = {**integration.config}
        for key in ("bot_id", "bot_username", "bot_name"):
            if meta.get(key):
                config[key] = meta[key]
        if config != integration.config:
            integration.config = config
            update_fields.append("config")
    integration.save(update_fields=update_fields)
    if integration.provider == IntegrationProvider.WEB:
        from chatballs.webchat.widgets import sync_widget_check_status

        sync_widget_check_status(integration, ok=ok)
    return integration
