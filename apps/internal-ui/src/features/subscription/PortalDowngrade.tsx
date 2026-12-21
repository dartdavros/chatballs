import { useEffect, useState, type CSSProperties } from "react";
import { ACCENT_SCALES } from "@chatballs/ui";
import { api } from "../../api/client";
import { fmt, t } from "../../i18n";
import { SelectField } from "../../shared/form-controls";
import { EmptyState, LoadingState } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { failureOf } from "./api";
import { validPrice } from "./pricing";
import type { ChangeQuote } from "./useChangeQuote";
import { changeSubscription, fetchPlans, type CloudPlan } from "./management";
import type { Subscription } from "./model";
import { DowngradeQuote, DowngradeResult, HistoryTerm, PortalEffects } from "./PortalDowngradeTerms";
import { DowngradeSummary } from "./TransitionSummary";
import "./portal-downgrade.css";

type Portal = { id: number; name: string };
export type DowngradeStep = "quote" | "choose" | "result";
type Data = { base: CloudPlan; portals: Portal[]; quote?: ChangeQuote };
type View = { data: Data } | { error: "error" | "denied" | "missing" } | null;

const actionAccent = {
  "--portal-action-fill": ACCENT_SCALES.sky[700],
  "--portal-action-hover": ACCENT_SCALES.sky[800],
  "--portal-action-focus-dark": ACCENT_SCALES.sky[400],
} as CSSProperties;

export function PortalDowngrade({ subscription, organizationName, accountId, step, navigate, refresh, openDialogs }: {
  subscription: Subscription;
  organizationName: string;
  accountId: number;
  step: DowngradeStep;
  navigate: (step: DowngradeStep | null) => void;
  refresh: () => Promise<void>;
  openDialogs: () => void;
}) {
  const { organization_id: organization, period_end: end } = subscription;
  const [view, setView] = useState<View>(null);
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const draftKey = ["subscription-portal", accountId, organization, end].join(":");
  const [draft, setDraft] = useState(() => sessionStorage.getItem(draftKey) ?? "");
  const applied = subscription.plan === "base" && subscription.terms_applied && Boolean(subscription.applied_portal_id);
  const applying = step === "result" && subscription.plan === "base" && !subscription.terms_applied;
  const selectedId = applied ? subscription.applied_portal_id : subscription.pending_portal_id;
  const confirmed = step === "result" && Boolean(selectedId) && (applied || subscription.pending_plan === "base");
  const card = confirmed || applying ? (applied ? "base-active-card" : "scheduled-card") :
    step === "quote" ? "downgrade-card" : "keep-portal-card";

  const requiresQuote = step !== "result" && subscription.plan === "team";
  useEffect(() => {
    let active = true;
    setView(null);
    Promise.all([
      fetchPlans(organization),
      requiresQuote ? api<ChangeQuote>(`/workspace/v1/cloud/organizations/${organization}/change/?plan=base`) : undefined,
      api<{ items: Portal[] }>("/api/v1/organizations/" + organization + "/management-session/portals/"),
    ]).then(([plans, quote, portals]) => {
      if (!active) return;
      if (quote && (!validPrice(quote.pricing) || quote.revision !== quote.pricing.revision)) {
        setView({ error: "error" });
        return;
      }
      const base = plans.items.find(plan => plan.code === "base");
      setView(base ? { data: { base, portals: portals.items, quote } } : { error: "missing" });
    }).catch(error => { if (active) setView({ error: failureOf(error) }); });
    return () => { active = false; };
  }, [organization, attempt, requiresQuote]);

  useEffect(() => {
    if (step !== "result" || applied) return;
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
    return () => window.clearInterval(timer);
  }, [step, applied, refresh]);

  const data = view && "data" in view ? view.data : null;
  const selected = data?.portals.find(portal => String(portal.id) === draft);
  const saved = data?.portals.find(portal => portal.id === selectedId);
  const available = subscription.plan === "team" && !subscription.cancel_scheduled && !subscription.order_id;
  const title = view && "error" in view ? t("subscription.change_plan") : confirmed || applying
    ? t(applied ? "subscription.portal_applied" : "subscription.portal_scheduled")
    : t(step === "quote" ? "subscription.portal_downgrade" : "subscription.portal_choose");

  function choose(id: string) {
    setDraft(id);
    sessionStorage.setItem(draftKey, id);
    setFailed(false);
  }

  async function schedule(portal?: Portal) {
    if (!data?.quote) return;
    setBusy(true);
    setFailed(false);
    try {
      await changeSubscription(organization, { plan: "base", quote_revision: data.quote.revision, ...(portal ? { portal_id: portal.id } : {}) });
      sessionStorage.removeItem(draftKey);
      setDraft("");
      await refresh();
      navigate(portal ? "result" : null);
    } catch {
      setFailed(true);
      retry(value => value + 1);
    } finally {
      setBusy(false);
    }
  }

  const seats = data?.quote?.seats ?? subscription.pending_seats ?? subscription.seats;
  const error = failed && <p className="order-error" role="alert">{t("subscription.manage_failed")}</p>;
  return <div className="subscription-page subscription-transition portal-downgrade" style={actionAccent}>
    <header className="settings-head"><div><h2>{title}</h2>
      {view && !("error" in view) && <p>{t("subscription.portal_organization", { name: organizationName })}</p>}
    </div></header>
    <article className={"administration-card " + card}>
      {!view || applying ? <div role="status"><LoadingState variant="inline" /></div>
        : "error" in view ? <><EmptyState title={t(view.error === "denied" ? "subscription.denied" :
          view.error === "missing" ? "subscription.not_found" : "subscription.load_failed")} />
          {view.error === "error" && <Button variant="secondary" onClick={() => retry(value => value + 1)}>{t("common.try_again")}</Button>}</>
        : confirmed && saved && (applied || subscription.pending_price != null) ? <DowngradeResult subscription={subscription} base={view.data.base}
          portalName={saved.name} otherCount={view.data.portals.length - 1} applied={applied} openDialogs={openDialogs} />
        : step === "result" || !available || !view.data.quote ? <><EmptyState title={t("subscription.not_found")} />
          <Button variant="secondary" onClick={() => navigate(null)}>{t("subscription.portal_back_subscription")}</Button></>
        : step === "quote" ? <DowngradeQuote subscription={subscription} base={view.data.base} count={view.data.portals.length}
          seats={seats} amount={view.data.quote.next_payment?.pricing.due_rub ?? view.data.quote.monthly_price} busy={busy} error={error} back={() => navigate(null)}
          next={() => view.data.portals.length > 1 ? navigate("choose") : void schedule(view.data.portals[0])} />
        : <><DowngradeSummary plan={view.data.base} seats={seats} amount={view.data.quote.next_payment?.pricing.due_rub ?? view.data.quote.monthly_price} starts={end}
          note={t("subscription.portal_choice_note")} />
          <div className="order-payment">
            <SelectField label={t("subscription.portal_field")} value={selected ? draft : ""}
              options={view.data.portals.map(portal => [String(portal.id), portal.name])}
              adornment={selected ? undefined : <span className="order-hint">
                {view.data.portals.length === 3 ? t("subscription.portal_placeholder_three")
                  : t("subscription.portal_placeholder", { count: fmt.number(view.data.portals.length) })}
              </span>} onChange={choose} />
            <p className="order-hint keep-portal-effects" aria-live="polite">
              <PortalEffects context="choice" count={view.data.portals.length - 1} names={selected && view.data.portals
                .filter(portal => portal.id !== selected.id).map(portal => portal.name)} />
            </p>
          </div>
          <dl className="billing-period"><HistoryTerm starts={end} months={view.data.base.history_months} /></dl>
          {error}
          <div className="order-actions keep-portal-actions">
            <Button variant="primary" disabled={!selected || busy} onClick={() => void schedule(selected)}>
              {t("subscription.portal_schedule_action")}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => navigate("quote")}>{t("subscription.portal_back")}</Button>
          </div>
        </>}
    </article>
  </div>;
}
