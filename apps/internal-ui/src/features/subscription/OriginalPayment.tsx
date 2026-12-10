import { fmt, t } from "../../i18n";
import { money, seatsLabel, type SubscriptionPayment } from "./model";
import { paymentTitle } from "./refund";

export function OriginalPayment({ payment }: { payment: SubscriptionPayment }) {
  const method = payment.provider === "yookassa" ? t("subscription.method_yookassa") :
    payment.provider === "tochka" ? t("subscription.method_invoice") : "";
  const plan = t("subscription.plan_heading", { plan: payment.plan_name });
  const seats = seatsLabel(payment.seats);
  return <section className="order-summary refund-original-payment" aria-label={t("subscription.refund_original")}>
    <div className="order-price-line">
      <div className="refund-payment-description"><h3>{paymentTitle(payment)}</h3>
        <p>{payment.kind === "first" ? [seats, plan].join(" · ") : [plan, seats].join(" · ")}</p>
      </div>
      <div className="order-total"><span>{t("subscription.refund_paid")}</span><strong>{money(payment.amount)}</strong></div>
    </div>
    <p className="order-hint refund-payment-meta">{method}{method && payment.recorded_at && " · "}
      {payment.recorded_at && <time dateTime={payment.recorded_at}>{fmt.fullDate(payment.recorded_at)}</time>}
    </p>
  </section>;
}
