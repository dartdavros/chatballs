import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { LogoSpinner } from "../../shared/icons";
import type { InvitationStatus } from "./pricing";

type Props = {
  status: InvitationStatus; saved: boolean; editable: boolean; disabled: boolean; checking: boolean;
  check: (code: string) => void; clear: () => void;
};

export function OrderPromo({ status, saved, editable, disabled, checking, check, clear }: Props) {
  const invalid = status === "expired" || status === "invalid";
  const [opened, show] = useState(false);
  const [draft, setDraft] = useState("");
  const [empty, warn] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const edit = editable && (opened || invalid);
  const confirmed = status === "eligible" || saved;
  useEffect(() => { if (edit && !checking) field.current?.focus(); }, [edit, checking]);

  useEffect(() => { if (status === "eligible") show(false); }, [status]);

  function submit() {
    if (disabled) return;
    const value = draft.trim();
    if (!value) { warn(true); field.current?.focus(); return; }
    setDraft(value);
    check(value);
  }

  if (status === "unavailable") return <div className="order-promo">
    <span role="alert">{t("subscription.promo_failed")}</span>
    {saved && <span>{t("subscription.promo_eligible")}</span>}
    {editable && <div className="order-promo-controls">
      <button type="button" className="order-promo-link" disabled={disabled}
        onClick={() => { if (draft) submit(); else { clear(); show(true); } }}>
        {t(checking ? "subscription.promo_wait" : "subscription.promo_retry")}
      </button>
      {!saved && <button type="button" className="order-promo-link" disabled={disabled} onClick={clear}>
        {t("subscription.promo_skip")}
      </button>}
    </div>}
  </div>;

  if (status === "paying_customer" || status === "conflict") return <div className="order-promo">
    <span role="status">{t(status === "conflict" ? "subscription.promo_conflict" : "subscription.promo_paying")}</span>
    <a className="order-promo-link" href="https://chatballs.ru/services/#open-chat" target="_blank" rel="noopener noreferrer">
      {t("subscription.promo_chat")}
    </a>
  </div>;

  if (!editable && !invalid && !confirmed) return null;
  const message = empty ? t("subscription.promo_empty") : invalid
    ? t(status === "expired" ? "subscription.promo_expired" : "subscription.promo_invalid") : "";
  return <div className="order-promo">
    {confirmed && <span role="status">{t("subscription.promo_eligible")}</span>}
    {!editable && invalid && <span role="alert">{message}</span>}
    {editable && <button type="button" className="order-promo-link" aria-expanded={edit} disabled={disabled}
      onClick={() => { if (invalid) clear(); warn(false); show(!edit); }}>
      {t(confirmed ? "subscription.promo_other" : "subscription.promo_open")}
    </button>}
    {edit && <form className="order-promo-input" onSubmit={event => { event.preventDefault(); submit(); }}>
      <label>{t("subscription.promo_label")}
        <input ref={field} aria-invalid={!!message} autoComplete="off" disabled={disabled} value={draft}
          onChange={event => { setDraft(event.target.value); warn(false); show(true); if (invalid) clear(); }} />
      </label>
      {message && <span role="alert">{message}</span>}
      <button type="submit" className="order-promo-check" disabled={disabled} aria-busy={checking}>
        <span>{t("subscription.promo_check")}</span>{checking && <LogoSpinner size={21} />}
      </button>
    </form>}
  </div>;
}
