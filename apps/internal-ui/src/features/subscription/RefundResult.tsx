import { fmt, t } from "../../i18n";
import { StatusPill } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { money } from "./model";
import type { PaymentRefund } from "./refund";
import "./refund-result.css";

type Agreed = Extract<PaymentRefund, { status: "confirmed" }>;

function payoutMoney(amount: string) {
  const [whole, fraction = "00"] = amount.split(".");
  const showCents = fraction !== "00";
  const parts = new Intl.NumberFormat(fmt.tag(), { minimumFractionDigits: showCents ? 2 : 0 }).formatToParts(BigInt(whole));
  return parts.map(p => p.type === "fraction" ? fraction : p.value).join("") + " " + t("subscription.currency_symbol");
}

function MoscowTime({ instant }: { instant: string }) {
  const time = new Intl.DateTimeFormat(fmt.tag(), { timeZone: "Europe/Moscow", day: "numeric", month: "long",
    year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instant));
  return <time dateTime={instant}>{t("refund_result.moscow", { time })}</time>;
}

function Access({ decision, pilot }: { decision?: Agreed; pilot: boolean }) {
  if (!decision?.access_ends_at) return <>{t("refund_result.unchanged")}<small>{t("refund_result.kept")}</small></>;
  const ended = Boolean(decision.access_applied_at);
  return <>{t(ended ? "refund_result.ended" : "refund_result.until")} <MoscowTime instant={decision.access_ends_at}/>
    {(!ended || pilot) && <small>{t(ended ? "refund_result.pilot_now" : "refund_result.pilot_next")}</small>}</>;
}

function PayoutDetails({ decision }: { decision?: Agreed }) {
  const payout = decision?.payout, status = payout?.status ?? "none";
  return <section className="refund-result-section" aria-labelledby="refund-payout">
    <h3 id="refund-payout">{t("refund_result.payout")}</h3>
    <dl className="billing-period">
      <div><dt>{t("refund_result.payout_status")}</dt><dd><StatusPill label={t(`refund_result.${status}`)}
        status={status === "complete" ? "healthy" : status === "none" ? "archived" : "pending"}/></dd></div>
      {payout && <><div><dt>{t("refund_result.confirmed")}</dt><dd>{payoutMoney(payout.confirmed)}
        {payout.executed_at && <small><MoscowTime instant={payout.executed_at}/></small>}</dd></div>
        {status !== "complete" && <div><dt>{t("refund_result.remaining")}</dt><dd>{payoutMoney(payout.remaining)}</dd></div>}</>}
    </dl>
  </section>;
}

export function RefundResult({ refund, pilot, onClose, onPayment }: {
  refund: PaymentRefund; pilot: boolean; onClose: () => void; onPayment: () => void;
}) {
  const agreed = refund.status === "confirmed" ? refund : undefined;
  return <><section className="refund-result-section" aria-labelledby="refund-decision">
    <h3 id="refund-decision">{t("refund_result.decision_title")}</h3>
    <dl className="billing-period">
      <div><dt>{t("refund_result.decision")}</dt><dd><StatusPill status={agreed ? "healthy" : "blocked"}
        label={t(agreed ? "refund_result.approved" : "refund_result.denied")}/></dd></div>
      <div><dt>{t("subscription.refund_reason")}</dt><dd>{t(refund.category === "early" ? "subscription.refund_early" : "subscription.refund_error")}</dd></div>
      <div><dt>{t("refund_result.amount")}</dt><dd>{agreed ? <strong>{money(agreed.amount)}</strong> : t("refund_result.no_amount")}</dd></div>
      <div><dt>{t("refund_result.access")}</dt><dd><Access decision={agreed} pilot={pilot}/></dd></div>
    </dl>
  </section><PayoutDetails decision={agreed}/>
    <div className="order-actions refund-result-actions">
      <Button variant="primary" onClick={onClose}>{t("subscription.refund_return")}</Button>
      <Button variant="secondary" onClick={onPayment}>{t("subscription.refund_payment_open")}</Button>
    </div></>;
}
