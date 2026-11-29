import { PROVIDERS, type Integration } from "./model";
import { RowActions, StatusCell } from "./rows";
import { t } from "../../i18n";
import { ProviderLogo } from "./provider-cards/ProviderLogo";
import { providerBalance } from "./provider-cards/details";

type ProvidersTableProps = {
  items: Integration[];
  testingId: number | null;
  onTest: (integration: Integration) => void;
  onEdit: (integration: Integration) => void;
  onToggleActive: (integration: Integration) => void;
  onDelete: (integration: Integration) => void;
};

export function ProvidersTable({ items, testingId, onTest, onEdit, onToggleActive, onDelete }: ProvidersTableProps) {
  return (
    <div className="table-card">
      <table className="baseline-table">
        <thead>
          <tr>
            <th>{t("settings.title")}</th>
            <th className="ai-provider-table-balance">{t("navigation.provider_balance")}</th>
            <th>{t("settings.secret")}</th>
            <th>{t("settings.config")}</th>
            <th>{t("common.status_2")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const meta = PROVIDERS[item.provider];
            return (
              <tr key={item.id}>
                <td>
                  <div className="product-cell">
                    <ProviderLogo provider={item.provider} />
                    <span><strong>{item.name}</strong><small>{meta.label}</small></span>
                  </div>
                </td>
                <td className="ai-provider-table-balance">
                  {providerBalance(item) ?? <span className="product-empty-value">{t("navigation.provider_balance_missing")}</span>}
                </td>
                <td>{item.hasSecret ? <code className="ai-mono">{item.secretMasked || "••••••••"}</code> : <span className="product-empty-value">—</span>}</td>
                <td className="integration-config">
                  <span>{item.kind === "SPEECH_PROVIDER" && item.config.folderId
                    ? t("navigation.speech_folder", { folder: item.config.folderId })
                    : item.config.baseUrl || meta.defaultBaseUrl || "—"}</span>
                  {item.config.defaultModel && <small>{item.config.defaultModel}</small>}
                </td>
                <td><StatusCell integration={item} /></td>
                <td className="row-actions">
                  <RowActions integration={item} testing={testingId === item.id} onTest={onTest} onEdit={onEdit} onToggleActive={onToggleActive} onDelete={onDelete} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
