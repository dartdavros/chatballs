import { t } from "../../../i18n";
import { Icon } from "../../../shared/icons";

export function ProviderName({ label, connected }: { label: string; connected: boolean }) {
  return <span className="ai-provider-name">
    {connected && <span className="ai-provider-connected" role="img" aria-label={t("common.connected")}>
      <Icon name="check" size={14} strokeWidth={2.6} />
    </span>}
    <strong>{label}</strong>
  </span>;
}
