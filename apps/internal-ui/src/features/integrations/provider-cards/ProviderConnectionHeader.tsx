import { t } from "../../../i18n";
import { Icon } from "../../../shared/icons";
import type { AiProvider, Integration } from "../model";
import { providerBalance, providerCardDetails, providerConnected } from "./details";
import { ProviderLogo } from "./ProviderLogo";
import { ProviderName } from "./ProviderName";
import "./provider-connection-header.css";

export function ProviderConnectionHeader({ provider, integration }: { provider: AiProvider; integration?: Integration }) {
  const { label, description, requiresProxy, consoleUrl } = providerCardDetails(provider);
  const balance = providerBalance(integration);

  return <div className="ai-provider-connection-header">
    <div className="ai-provider-connection-identity">
      <ProviderLogo provider={provider} />
      <div className="ai-provider-connection-label">
        <ProviderName label={label} connected={providerConnected(integration)} />
        {description && <span className="ai-provider-detail">{description}</span>}
        {requiresProxy && <small className="ai-provider-proxy">{t("navigation.provider_proxy_required")}</small>}
      </div>
    </div>
    {(consoleUrl || balance) && <div className="ai-provider-connection-actions">
      <div className="ai-provider-detail ai-provider-connection-balance">
        {t("navigation.provider_balance")}
        <b>{balance ?? (integration ? t("navigation.provider_balance_missing") : "—")}</b>
      </div>
      {consoleUrl && <a className="secondary-button" href={consoleUrl} target="_blank" rel="noopener noreferrer">
        {t("navigation.provider_console")}
        <Icon name="external" size={13} strokeWidth={2.2} />
      </a>}
    </div>}
  </div>;
}
