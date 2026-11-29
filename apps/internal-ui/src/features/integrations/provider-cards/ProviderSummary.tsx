import { t } from "../../../i18n";
import type { AiProvider, Integration } from "../model";
import { providerBalance, providerCardDetails, providerConnected } from "./details";
import { ProviderLogo } from "./ProviderLogo";
import { ProviderName } from "./ProviderName";

export function ProviderSummary({ provider, integration, pending }: {
  provider: AiProvider; integration?: Integration; pending?: boolean;
}) {
  const { label, description, requiresProxy } = providerCardDetails(provider);
  const balance = providerBalance(integration);
  const detail = description ?? (integration ? t("navigation.provider_balance_unavailable")
    : pending ? "—" : t("navigation.provider_not_connected"));

  return <span className="ai-provider-summary">
    <ProviderLogo provider={provider} />
    <ProviderName label={label} connected={providerConnected(integration)} />
    <span className="ai-provider-detail">
      {balance ? <>{t("navigation.provider_balance")} <b>{balance}</b></> : detail}
    </span>
    {requiresProxy && <small className="ai-provider-proxy">{t("navigation.provider_proxy_required")}</small>}
  </span>;
}
