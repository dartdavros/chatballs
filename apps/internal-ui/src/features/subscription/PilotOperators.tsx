import { useEffect, useRef, useState } from "react";
import { Checkbox } from "antd";
import { fmt, t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { operatorKey, savePilotOperators, type PilotOperatorSelection } from "./pilotOperatorApi";
import "./pilot-operators.css";

const statusKey = { active: "shared.active", invited: "pilot_operators.invited", blocked: "shared.blocked" } as const;

export function PilotOperators({ organizationId, selection, onSaved }: {
  organizationId: string; selection: PilotOperatorSelection; onSaved: () => void;
}) {
  const [draft, setDraft] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const interacted = useRef(false);
  const editing = draft !== null;
  const selected = selection.items.filter(item => item.selected);
  useEffect(() => { if (interacted.current) heading.current?.focus(); }, [editing]);

  async function save(keys: string[]) {
    setBusy(true);
    setFailed(false);
    try {
      await savePilotOperators(organizationId, selection.items.filter(item => keys.includes(operatorKey(item))));
      onSaved();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <section className="pilot-operators" aria-labelledby="operators-heading">
    <h2 id="operators-heading" ref={heading} tabIndex={-1}>{t(editing ? "pilot_operators.choose_title"
      : selected.length ? "pilot_operators.saved" : "pilot_operators.paused")}</h2>
    {draft ? <>
      <p className="order-hint" aria-live="polite">{t("pilot_operators.count", {
        chosen: fmt.number(draft.length), limit: fmt.number(selection.limit),
      })}</p>
      <div className="pilot-seat-choices" role="group" aria-labelledby="operators-heading">
        {selection.items.map(item => {
          const key = operatorKey(item);
          const checked = draft.includes(key);
          return <Checkbox key={key} aria-label={item.name} checked={checked}
            disabled={busy || (draft.length >= selection.limit && !checked)}
            onChange={event => setDraft(event.target.checked ? [...draft, key] : draft.filter(value => value !== key))}>
            {item.name}<small>{t(statusKey[item.status])}</small>
          </Checkbox>;
        })}
      </div>
      {failed && <p className="order-error" role="alert">{t("subscription.load_failed")}</p>}
      <div className="order-actions">
        <Button variant="primary" disabled={!draft.length || busy} onClick={() => void save(draft)}>
          {t("pilot_operators.save")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => { setFailed(false); setDraft(null); }}>
          {t("common.cancel")}
        </Button>
      </div>
    </> : <>
      {selected.length ? <ul className="pilot-seat-result">{selected.map(item =>
        <li key={operatorKey(item)}>{item.name} · {t(statusKey[item.status])}</li>,
      )}</ul> : <p className="order-hint">{t(selection.limit === 2 && selection.items.length === 4
        ? "pilot_operators.four_staff" : "pilot_operators.staff", {
        limit: fmt.number(selection.limit), count: fmt.number(selection.items.length),
      })}</p>}
      <div className="order-actions">
        <Button variant={selected.length ? "secondary" : "primary"} onClick={() => {
          interacted.current = true;
          setDraft(selected.map(operatorKey));
        }}>{t(selected.length ? "pilot_operators.edit" : "pilot_operators.choose")}</Button>
      </div>
    </>}
  </section>;
}
