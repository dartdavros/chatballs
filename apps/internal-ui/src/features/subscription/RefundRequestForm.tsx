import { useRef, useState } from "react";
import { ConfigProvider } from "antd";
import { t } from "../../i18n";
import { SelectField, TextAreaField } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { isCategory, requestRefund, type PaymentRefund, type RefundDraft } from "./refund";
import { MAX_REFUND_COMMENT, readDraft, saveDraft } from "./refundDraft";

export function RefundRequestForm({ org, payment, storageKey, onReceived, onRefresh, onBack }: {
  org: string; payment: number; storageKey: string; onReceived: (refund: PaymentRefund) => void;
  onRefresh: () => void; onBack: () => void;
}) {
  const [draft, setDraft] = useState(() => readDraft(storageKey));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const submitting = useRef(false);
  function update(next: RefundDraft) {
    setDraft(next);
    saveDraft(storageKey, next);
    setFailed(false);
  }
  async function submit() {
    if (!isCategory(draft.category) || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const refund = await requestRefund(org, payment, draft.category, draft.comment);
      saveDraft(storageKey, null);
      onReceived(refund);
    } catch {
      setFailed(true);
      onRefresh();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return <form className="order-payment" aria-label={t("subscription.refund_form")}
    aria-busy={busy} onSubmit={event => { event.preventDefault(); void submit(); }}>
    <ConfigProvider getPopupContainer={trigger => trigger?.closest<HTMLElement>(".ant-modal-content") ?? document.body}>
      <SelectField label={t("subscription.refund_reason")} value={draft.category} disabled={busy}
        options={[["early", t("subscription.refund_early")], ["error", t("subscription.refund_error")]]}
        adornment={!draft.category && <span className="order-hint">{t("subscription.refund_choose")}</span>}
        onChange={category => { if (isCategory(category)) update({ ...draft, category }); }} />
    </ConfigProvider>
    {draft.category && <p className="order-hint" aria-live="polite">
      {t(draft.category === "early" ? "subscription.refund_early_hint" : "subscription.refund_error_hint")}
    </p>}
    <TextAreaField label={t("subscription.refund_comment_optional")} value={draft.comment}
      disabled={busy} maxLength={MAX_REFUND_COMMENT} onChange={comment => update({ ...draft, comment })} />
    <p className="order-hint">{t("subscription.refund_note")}</p>
    {failed && <p className="order-error" role="alert">{t("subscription.refund_failed")}</p>}
    <div className="order-actions">
      <Button type="submit" variant="primary" disabled={!draft.category || busy}>{t("subscription.refund_submit")}</Button>
      <Button variant="secondary" disabled={busy} onClick={onBack}>{t("subscription.refund_back_payment")}</Button>
    </div>
  </form>;
}
