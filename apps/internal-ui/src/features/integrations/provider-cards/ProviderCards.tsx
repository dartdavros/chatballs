import { t } from "../../../i18n";
import { Icon } from "../../../shared/icons";
import { ToneBadge } from "../../../shared/ui-controls";
import { AI_PROVIDER_ORDER, type AiProvider, type Integration } from "../model";
import { providerCardConnection } from "./details";
import { ProviderSummary } from "./ProviderSummary";

export function ProviderCards({ items, pending, onSelect }: {
  items: Integration[]; pending: boolean; onSelect: (provider: AiProvider) => void;
}) {
  return <div className="ai-provider-grid">
    {AI_PROVIDER_ORDER.map(provider => (
      <button key={provider} type="button" className="ai-provider-option" data-provider={provider}
        onClick={() => onSelect(provider)}>
        {provider === "CHATROUTER" && <ToneBadge className="ai-provider-recommendation" bg="var(--chatrouter-recommendation-bg)" color="var(--chatrouter-brand-mid)">
          <Icon name="shield" size={12} strokeWidth={1.9} />
          {t("navigation.provider_recommended")}
        </ToneBadge>}
        <ProviderSummary provider={provider} integration={providerCardConnection(items, provider)} pending={pending} />
      </button>
    ))}
  </div>;
}
