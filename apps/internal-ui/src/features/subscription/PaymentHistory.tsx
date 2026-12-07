import { fmt, t } from "../../i18n";
import { Avatar } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { money, seatsLabel, type Subscription, type SubscriptionPayment } from "./model";
import { orderPath } from "./order";

// История платежей и счета — карточка из кадра 13 «Подписка». Оплаченный заказ
// открывается на своей странице: там способ оплаты, счёт и результат.
export function PaymentHistory({ subscription, onRefund }: {
  subscription: Subscription;
  onRefund: (payment: SubscriptionPayment) => void;
}) {
  const { payments, invoices } = subscription;
  return <section className="administration-card subscription-ledger">
    <section aria-labelledby="subscription-payments-heading">
      <h2 id="subscription-payments-heading">{t("subscription.history_title")}</h2>
      {payments.length === 0
        ? <p>{t("subscription.no_payments")}</p>
        : payments.map((payment) => (
          <div className="billing-payment" key={payment.id}>
            <div>
              <strong><time dateTime={payment.recorded_at}>{fmt.fullDate(payment.recorded_at)}</time></strong>
              <small>{t("subscription.payment_detail", { plan: payment.plan_name, seats: seatsLabel(payment.seats) })}</small>
              {payment.confirmed_by && <small className="billing-author">
                <Avatar employee={{ fullName: payment.confirmed_by, email: "", avatarUrl: "" }} />
                <span>{t("subscription.confirmed_by", { name: payment.confirmed_by })}</span>
                {payment.confirmed_at && <time dateTime={payment.confirmed_at}>{fmt.shortDateTime(payment.confirmed_at)}</time>}
              </small>}
            </div>
            <strong className="paid-amount">{money(payment.amount)}</strong>
            <a className="secondary-button billing-order-link" href={orderPath(subscription.organization_id, payment.order_id)}>
              {t("subscription.order_open")}
            </a>
            {payment.refund_status
              ? <span className="billing-refund-status" role="status">{t("subscription.refund_requested")}</span>
              : <Button variant="secondary" onClick={() => onRefund(payment)}>{t("subscription.request_refund")}</Button>}
          </div>
        ))}
    </section>
    <section className="billing-invoices" aria-labelledby="subscription-invoices-heading">
      <h2 id="subscription-invoices-heading">{t("subscription.invoices_title")}</h2>
      {invoices.length === 0
        ? <p>{t("subscription.no_invoices")}</p>
        : invoices.map((invoice) => (
          <div className="billing-payment" key={invoice.id}>
            <div>
              <strong>{invoice.number}</strong>
              <small><time dateTime={invoice.created_at}>{fmt.fullDate(invoice.created_at)}</time></small>
            </div>
            <strong className="paid-amount">{money(invoice.amount)}</strong>
          </div>
        ))}
    </section>
  </section>;
}
