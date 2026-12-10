import { Modal } from "antd";
import { useCallback, useEffect, useRef } from "react";
import { fmt, t } from "../../i18n";
import { Icon } from "../../shared/icons";
import { Button } from "../../shared/ui-controls";
import type { Subscription, SubscriptionPayment } from "./model";
import { OriginalPayment } from "./OriginalPayment";
import { selectedRequest, type PaymentRefund } from "./refund";
import { draftKey } from "./refundDraft";
import type { RefundStep, useRefundNavigation } from "./refundNavigation";
import { RefundRequestForm } from "./RefundRequestForm";
import { RefundReview } from "./RefundReview";
import { RefundResult } from "./RefundResult";

export function availableStep(step: RefundStep, payment: SubscriptionPayment, request?: string) {
  if (step === "payment") return step;
  return selectedRequest(payment, request) ? "refund-status" : payment.refund_status ? "payment" : "refund";
}

export function RefundDialog({ subscription, accountId, navigation, onReceived, onRefresh, openOrder }: {
  subscription: Subscription; accountId: number; navigation: ReturnType<typeof useRefundNavigation>;
  onReceived: (refund: PaymentRefund) => void; onRefresh: () => void; openOrder: (id: string) => void;
}) {
  const { selection, navigate, close, restoreFocus } = navigation;
  const last = useRef(selection);
  if (selection) last.current = selection;
  const shown = selection || last.current;
  const source = subscription.payments.find(p => p.id === shown?.id);
  const refund = source && selectedRequest(source, shown?.request);
  const payment = shown?.request && !refund ? undefined : source;
  const step = shown && payment ? availableStep(shown.step, payment, shown.request) : shown?.step;
  const isResult = step === "refund-status" && !!refund && refund.status !== "requested";
  useEffect(() => {
    if (selection && payment && step && (step !== selection.step || (step === "refund-status" && refund && !selection.request)))
      navigate(step, payment.id, refund?.id);
  }, [selection, payment, step, refund, navigate]);
  const isOpen = Boolean(selection);
  const focusHeading = useCallback((heading: HTMLHeadingElement | null) => {
    heading?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>(".hub-frame");
    if (!isOpen || !shell) return;
    const previous = shell.inert;
    shell.inert = true;
    return () => { shell.inert = previous; };
  }, [isOpen]);

  return <Modal open={isOpen} onCancel={close} afterClose={restoreFocus}
    className="decision-dialog subscription-modal" rootClassName="subscription-modal-root"
    title={<h2 className="subscription-modal-title" tabIndex={-1} ref={focusHeading}>
      {t(isResult ? "refund_result.title" : step === "payment" ? "subscription.refund_payment" : "subscription.refund_title")}
    </h2>}
    closeIcon={<Icon name="close" size={18} />} closable={{ "aria-label": t("subscription.close") }}
    width={640} centered footer={null} destroyOnHidden>
    <div className="refund-content">
      {!payment ? <section className="refund-unavailable">
        <h3>{t("subscription.refund_missing")}</h3><p className="order-hint">{t("subscription.refund_missing_hint")}</p>
        <div className="order-actions"><Button variant="primary" onClick={close}>{t("subscription.refund_return")}</Button></div>
      </section> : <>
        <OriginalPayment payment={payment} />
        {step === "payment" && <>
          {payment.period_start && payment.period_end && <dl className="billing-period">
            <div><dt>{t("subscription.paid_period")}</dt><dd>{t("subscription.period_range", {
              start: fmt.fullDate(payment.period_start), end: fmt.fullDate(payment.period_end),
            })}</dd></div>
          </dl>}
          <div className="refund-actions">
            {refund?.status === "requested" && <p className="order-hint">{t("subscription.refund_pending_note")}</p>}
            <div className="order-actions">
              {(!payment.refund_status || refund) && <Button variant="primary"
                onClick={() => navigate(refund ? "refund-status" : "refund", payment.id, refund?.id)}>
                {t(refund ? "subscription.refund_open" : "subscription.request_refund")}
              </Button>}
              {refund && refund.status !== "requested" && shown?.request ?
                <Button variant="secondary" onClick={close}>{t("subscription.refund_return")}</Button> :
                <Button variant="secondary" onClick={() => openOrder(payment.order_id)}>{t("subscription.order_open")}</Button>}
            </div>
          </div>
        </>}
        {step === "refund" && <RefundRequestForm key={payment.id} payment={payment.id} org={subscription.organization_id}
          storageKey={draftKey(subscription.organization_id, accountId, payment.id)} onReceived={onReceived}
          onRefresh={onRefresh} onBack={() => navigate("payment", payment.id)} />}
        {step === "refund-status" && refund && (isResult ?
          <RefundResult refund={refund} pilot={subscription.plan === "pilot"} onClose={close}
            onPayment={() => navigate("payment", payment.id, refund.id)}/> :
          <RefundReview subscription={subscription} refund={refund}
            onClose={close} onPayment={() => navigate("payment", payment.id, refund.id)}/>)}
      </>}
    </div>
  </Modal>;
}
