import { useState } from "react";
import { fmt, t } from "../../i18n";
import { SelectField } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { saveConnections, type ConnectionGroup, type ConnectionSelection } from "./pilotConnections";

function effects(group: ConnectionGroup, value: string, restore: boolean) {
  const provider = group.provider.toLowerCase() as Lowercase<ConnectionGroup["provider"]>;
  if (!value) {
    if (restore) return t(group.provider === "TELEGRAM" ? "pilot_grace.telegram_stays_paused" : "pilot_grace.will_stay_paused");
    return t(`pilot_connections.other_${provider}`) + " " + t("pilot_connections.settings_kept");
  }
  const names = group.options.filter(option => String(option.id) !== value)
    .map(option => t("subscription.portal_quoted_name", { name: option.name }));
  if (names.length === 0) return "";
  const key = restore
    ? names.length === 1 ? "pilot_grace.named_stays_paused" : "pilot_grace.named_stay_paused"
    : names.length === 1 ? "pilot_connections.paused_one" : "pilot_connections.paused_many";
  return t(key, {
    names: new Intl.ListFormat(fmt.tag()).format(names),
  });
}

export function PilotConnectionForm({ organizationId, selection, onSaved, onBack, restore = false }: {
  organizationId: string; selection: ConnectionSelection;
  onSaved: (selection: ConnectionSelection) => void; onBack: () => void; restore?: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(
    selection.groups.map(group => [group.provider, group.selected_id ? String(group.selected_id) : ""]),
  ));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const complete = selection.groups.length > 0 && selection.groups.every(group =>
    group.options.some(option => String(option.id) === values[group.provider]));

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      onSaved(await saveConnections(organizationId, selection.groups.map(group => Number(values[group.provider]))));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="order-payment pilot-connection-fields">
      {selection.groups.map(group => {
        const provider = group.provider.toLowerCase() as Lowercase<ConnectionGroup["provider"]>;
        const value = values[group.provider] ?? "";
        return <div key={group.provider} className="pilot-connection-field">
          <SelectField label={t(restore && group.provider === "TELEGRAM"
            ? "pilot_grace.restore_telegram_field" : `pilot_connections.field_${provider}`)} value={value}
            options={group.options.map(option => [String(option.id), option.name])} disabled={busy}
            adornment={value ? undefined : <span className="order-hint">{t("pilot_connections.placeholder")}</span>}
            onChange={next => { setValues(current => ({ ...current, [group.provider]: next })); setFailed(false); }} />
          <p className="order-hint pilot-connection-effects" aria-live="polite">{effects(group, value, restore)}</p>
        </div>;
      })}
      {selection.email_continues && <p className="order-hint">{t("pilot_connections.email_continues")}</p>}
      {failed && <p className="order-error" role="alert">{t("subscription.manage_failed")}</p>}
    </div>
    <div className="order-actions pilot-connection-actions">
      <Button variant="primary" disabled={!complete || busy} onClick={() => void save()}>
        {t(restore ? "pilot_grace.restore" : "pilot_connections.save")}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={onBack}>{t("subscription.portal_back")}</Button>
    </div>
  </>;
}
