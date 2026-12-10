import { fmt, t } from "../../i18n";
import { StatusPill } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import type { Subscription } from "./model";
import type { PaymentRefund } from "./refund";

export function RefundReview({ refund, subscription, onClose, onPayment }: {
  refund: PaymentRefund; subscription: Subscription; onClose: () => void; onPayment: () => void;
}) {
  const early = refund.category === "early";
  return <>
    <dl className="billing-period">
      <div><dt>{t("subscription.refund_status")}</dt><dd role="status">
        <StatusPill status="pending" label={t("subscription.refund_pending")} />
      </dd></div>
      <div><dt>{t("subscription.refund_reason")}</dt><dd>
        {t(early ? "subscription.refund_early" : "subscription.refund_error")}
        <small>{t(early ? "subscription.refund_early_review" : "subscription.refund_error_review")}</small>
      </dd></div>
      {refund.comment && <div><dt>{t("subscription.refund_comment")}</dt><dd className="refund-comment">{refund.comment}</dd></div>}
      <div><dt>{t("subscription.refund_current")}</dt><dd>
        {t("subscription.plan_heading", { plan: subscription.plan_name })}
        <small>{t("subscription.refund_access", { seats: fmt.number(subscription.seats) })}</small>
      </dd></div>
    </dl>
    <div className="order-actions refund-actions">
      <Button variant="primary" onClick={onClose}>{t("subscription.refund_return")}</Button>
      <Button variant="secondary" onClick={onPayment}>{t("subscription.refund_payment_open")}</Button>
    </div>
  </>;
}
