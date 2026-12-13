import { type FormEvent, useEffect, useRef, useState } from "react";

import { api } from "../../api/client";
import type { AuthenticatedUser } from "../../types";
import { Icon, LogoSpinner } from "../../shared/icons";
import { Button } from "../../shared/ui-controls";
import { AuthCodeInput } from "./AuthCodeInput";
import { AuthFrame } from "./AuthFrame";
import { TotpQr } from "./TotpQr";
import { t } from "../../i18n";

type Setup = { secret: string; otpauthUrl: string };

export function AuthTotpSetup({ onCancel, onConfirmed }: {
  onCancel: () => void;
  onConfirmed: (user: AuthenticatedUser) => void;
}) {
  const request = useRef<Promise<Setup> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [secret, setSecret] = useState("");
  const [otpauthUrl, setOtpauthUrl] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    request.current ??= api<Setup>("/api/v1/auth/totp/setup/");
    request.current.then((payload) => {
      if (!active) return;
      setSecret(payload.secret);
      setOtpauthUrl(payload.otpauthUrl);
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!secret || code.length !== 6 || submitting) return;
    setSubmitting(true);
    setError(false);
    try {
      const payload = await api<{ authenticated: true; user: AuthenticatedUser }>("/api/v1/auth/totp/confirm/", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      onConfirmed(payload.user);
    } catch {
      setError(true);
    } finally {
      setSubmitting(false);
    }
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <AuthFrame title={t("admin.setting_up_two_factor_authentication")} subtitle={t("admin.scan_qr_code_authenticator_app")} logo="shield" width={440}>
      <form className="auth-card auth-totp-setup-card" onSubmit={submit}>
        <div className="auth-totp-step"><span>1</span><strong>{t("admin.scan_qr_code")}</strong></div>
        {loadFailed ? <div className="auth-qr-shell" role="alert">{t("admin.could_not_load_data")}</div>
          : <TotpQr value={otpauthUrl} />}
        <p className="auth-secret-caption">{t("admin.cannot_scan_enter_key_manually")}</p>
        <div className="auth-secret-row">
          <code>{secret || (!loadFailed && <LogoSpinner size={16} />)}</code>
          <button type="button" onClick={copySecret} aria-label={t("common.copy_clipboard")} data-tip={t("common.copy_clipboard")} disabled={!secret}><Icon name={copied ? "check" : "copy"} size={15} /></button>
        </div>
        <div className="auth-totp-divider" />
        <div className="auth-totp-step second"><span>2</span><strong>{t("admin.enter_code_from_app")}</strong></div>
        <AuthCodeInput value={code} onChange={(nextCode) => { setCode(nextCode); setError(false); }} error={error} autoFocus />
        {error && <div className="auth-inline-error setup-error"><Icon name="warning" size={14} />{t("admin.code_did_not_match_try")}</div>}
        <Button className="auth-submit" type="submit" variant="primary" disabled={!secret || code.length !== 6 || submitting}>{t("admin.activate")}</Button>
      </form>
      <div className="auth-cancel-link"><button className="link is-muted" type="button" onClick={onCancel} disabled={submitting}>{t("common.cancel")}</button></div>
    </AuthFrame>
  );
}
