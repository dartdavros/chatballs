import { fmt, t } from "../../i18n";
import { Fragment } from "react";
import { Avatar } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { invoiceLabel, money, seatsLabel, type Subscription, type SubscriptionPayment } from "./model";
import { customerRequests, paymentTitle, type PaymentRefund } from "./refund";

function requestStatus(r: PaymentRefund) {
  return t(r.status === "requested" ? "subscription.refund_requested" :
    r.status === "confirmed" ? "refund_result.approved_row" : "refund_result.denied_row");
}

// История платежей и счета — карточка из кадра 13 «Подписка». Оплаченный заказ
// открывается на своей странице: там способ оплаты, счёт и результат.
export function PaymentHistory({ subscription, onRefund }: {
  subscription: Subscription;
  onRefund: (payment: SubscriptionPayment, request?: string) => void;
}) {
  const { payments, invoices } = subscription;
  return <section className="administration-card subscription-ledger">
    <section aria-labelledby="subscription-payments-heading">
      <h2 id="subscription-payments-heading">{t("subscription.history_title")}</h2>
      {payments.length === 0
        ? <p>{t("subscription.no_payments")}</p>
        : payments.map((payment) => {
          const [first, ...others] = customerRequests(payment);
          const reason = (r: PaymentRefund) => t(r.category === "early" ? "subscription.refund_early" : "subscription.refund_error");
          return <Fragment key={payment.id}><div className="billing-payment">
            <div>
              <strong>{payment.kind === "upgrade" ? paymentTitle(payment)
                : <time dateTime={payment.recorded_at}>{fmt.fullDate(payment.recorded_at)}</time>}</strong>
              <small>{t("subscription.payment_detail", { plan: payment.plan_name, seats: seatsLabel(payment.seats) })}</small>
              {payment.confirmed_by && <small className="billing-author">
                <Avatar employee={{ fullName: payment.confirmed_by, email: "", avatarUrl: "" }} />
                <span>{t("subscription.confirmed_by", { name: payment.confirmed_by })}</span>
                {payment.confirmed_at && <time dateTime={payment.confirmed_at}>{fmt.shortDateTime(payment.confirmed_at)}</time>}
              </small>}
              {first && <span className="billing-refund-status" id={`status-${first.id}`}>{requestStatus(first)}
                {others.length > 0 && ` · ${reason(first)}`}</span>}
            </div>
            <strong className="paid-amount">{money(payment.amount)}</strong>
            <Button variant="secondary" aria-describedby={first ? `status-${first.id}` : undefined} onClick={() => onRefund(payment, first?.id)}>
              {t(first ? "subscription.refund_open" : "subscription.refund_payment_open")}
            </Button>
          </div>{others.map(r => <div className="billing-payment" key={r.id}>
            <div className="billing-refund-status" id={`status-${r.id}`}>{requestStatus(r)} · {reason(r)}</div>
            <Button variant="secondary" aria-describedby={`status-${r.id}`} onClick={() => onRefund(payment, r.id)}>{t("subscription.refund_open")}</Button>
          </div>)}</Fragment>;
        })}
    </section>
    <section className="billing-invoices" aria-labelledby="subscription-invoices-heading">
      <h2 id="subscription-invoices-heading">{t("subscription.invoices_title")}</h2>
      {invoices.length === 0
        ? <p>{t("subscription.no_invoices")}</p>
        : invoices.map((invoice) => (
          <div className="billing-payment" key={invoice.id}>
            <div>
              <strong>{invoiceLabel(invoice)}</strong>
              <small><time dateTime={invoice.created_at}>{fmt.fullDate(invoice.created_at)}</time></small>
            </div>
            <strong className="paid-amount">{money(invoice.amount)}</strong>
          </div>
        ))}
    </section>
  </section>;
}
