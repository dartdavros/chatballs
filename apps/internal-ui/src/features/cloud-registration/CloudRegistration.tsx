// Кадр 05 набора «Регистрация и письмо»: продолжение регистрации из письма.
//
// Если учётной записи для адреса ещё нет, посетитель задаёт пароль прямо здесь —
// той же формой, что у штатного сброса пароля. Существующий адрес идёт обычным
// входом с MFA: приложение только говорит об этом через onUseLogin.
import { type FormEvent, useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { Button } from "../../shared/ui-controls";
import { t } from "../../i18n";
import { AuthField } from "../auth/AuthField";
import { AuthFrame } from "../auth/AuthFrame";
import { passwordIsValid, passwordLabel, passwordScore } from "../auth/password";
import { RegistrationChecking, RegistrationRefusal } from "./RegistrationFrames";
import {
  type RegistrationLink,
  previewRegistration,
  registrationFailure,
  signUpRegistration,
} from "./model";

type Status = "checking" | "invalid" | "unavailable" | "password";

export function CloudRegistration({ link, onUseLogin, onRegistered }: {
  link: RegistrationLink;
  /** Действующая учётная запись: продолжает обычный вход, форма пароля не нужна. */
  onUseLogin: () => void;
  /** Регистрация подтверждена; null — маршрут назначения ещё не готов. */
  onRegistered: (nextPath: string | null) => void;
}) {
  const [status, setStatus] = useState<Status>("checking");
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setStatus("checking");
    previewRegistration(link)
      .then((payload) => {
        if (!active) return;
        if (payload.loginRequired) { onUseLogin(); return; }
        setStatus("password");
      })
      .catch((caught: unknown) => {
        if (!active) return;
        const failure = registrationFailure(caught instanceof ApiError ? caught.status : 0);
        setStatus(failure === "unavailable" ? "unavailable" : "invalid");
      });
    return () => { active = false; };
  }, [link, attempt, onUseLogin]);

  const score = passwordScore(password);
  const mismatch = confirm.length > 0 && password !== confirm;
  const valid = passwordIsValid(password, mismatch) && confirm.length > 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const step = await signUpRegistration(link, password);
      onRegistered(step.nextPath);
    } catch (caught: unknown) {
      // Адрес успели зарегистрировать, пока форма была открыта: дальше — вход.
      if (caught instanceof ApiError && caught.status === 409) { onUseLogin(); return; }
      setError(t("admin.could_not_save_password"));
    } finally {
      setSubmitting(false);
    }
  }

  if (status === "checking") return <RegistrationChecking />;
  if (status === "invalid" || status === "unavailable") {
    return (
      <RegistrationRefusal
        kind={status}
        onRetry={() => setAttempt((value) => value + 1)}
        onSignIn={status === "invalid" ? onUseLogin : undefined}
      />
    );
  }

  return (
    <AuthFrame
      title={t("common.new_password")}
      subtitle={t("cloud_registration.password_subtitle")}
      logo="shield"
      width={420}
    >
      <form className="auth-card" onSubmit={submit}>
        {error && <div className="auth-error"><span className="auth-error-dot">!</span><span>{error}</span></div>}
        <label className="field-label">{t("common.new_password")}</label>
        <AuthField icon="lock" value={password} onChange={setPassword} placeholder={t("common.at_least_10_characters")} type="password" />
        <div className={`password-strength score-${score}`}>
          <div>{[0, 1, 2, 3].map((item) => <span className={item < score ? "active" : ""} key={item} />)}</div>
          <p>{passwordLabel(score)}</p>
        </div>
        <label className="field-label">{t("admin.repeat_password")}</label>
        <AuthField icon="lock" value={confirm} onChange={setConfirm} placeholder={t("common.repeat_new_password")} type="password" error={mismatch} />
        {mismatch && <div className="auth-inline-error">{t("common.passwords_do_not_match")}</div>}
        <div className="password-requirements">
          <strong>{t("common.password_requirements")}</strong>
          <span className={password.length >= 10 ? "done" : ""}>{t("common.at_least_10_characters_long")}</span>
          <span className={/\d/.test(password) ? "done" : ""}>{t("common.contains_digit")}</span>
          <span className={/[A-Za-zА-Яа-я]/.test(password) && /[^A-Za-zА-Яа-я0-9]/.test(password) ? "done" : ""}>{t("common.letters_special_character")}</span>
        </div>
        <Button className="auth-submit" type="submit" variant="primary" disabled={!valid || submitting}>
          {t("admin.save_sign")}
        </Button>
      </form>
    </AuthFrame>
  );
}
