// Кадры 06 и 07 набора «Регистрация и письмо»: проверка ссылки, отказ ссылки,
// недоступность сервиса и ожидание готовности рабочего пространства.
//
// Обе ветки продолжения регистрации показывают одни и те же состояния, и
// второй набор тех же подписей разошёлся бы с первым.
//
// Состояние называет ЗАГОЛОВОК кадра; плашка внутри показывает иконку и
// объяснение и своего заголовка не повторяет. В макете там стоял второй
// заголовок, и на экране получалось «Ссылка недействительна» дважды подряд
// разными словами — владелец это отклонил.
import { Icon, LogoSpinner } from "../../shared/icons";
import { Button } from "../../shared/ui-controls";
import { t } from "../../i18n";
import { AuthFrame } from "../auth/AuthFrame";

/** Проверка ссылки: спиннер и подпись, без действия. */
export function RegistrationChecking() {
  return (
    <AuthFrame title={t("cloud_registration.checking_title")} subtitle={t("cloud_registration.subtitle")} logo="shield" width={420}>
      <div className="auth-card invalid-card">
        <div className="auth-recovery-sent" role="status">
          <div className="auth-recovery-sent-icon" aria-hidden="true"><LogoSpinner size={26} /></div>
          <p>{t("admin.one_moment")}</p>
        </div>
        <Button className="auth-submit" variant="primary" disabled>{t("cloud_registration.checking_action")}</Button>
      </div>
    </AuthFrame>
  );
}

/**
 * Ссылка не подходит либо сервис недоступен.
 *
 * Погашенная и истёкшая ссылка выглядят одинаково: снаружи их не различить.
 * Отказ сервиса показывается отдельно — он не означает, что ссылка просрочена,
 * и его можно повторить.
 */
export function RegistrationRefusal({ kind, onRetry, onSignIn }: {
  kind: "invalid" | "unavailable";
  onRetry?: () => void;
  onSignIn?: () => void;
}) {
  const unavailable = kind === "unavailable";
  return (
    <AuthFrame
      title={unavailable ? t("cloud_registration.unavailable_heading") : t("cloud_registration.invalid_title")}
      subtitle={unavailable ? t("cloud_registration.subtitle") : t("cloud_registration.invalid_subtitle")}
      logo="shield"
      width={420}
    >
      <div className="auth-card invalid-card">
        <div className="auth-recovery-sent">
          <div className="auth-recovery-sent-icon warning" aria-hidden="true"><Icon name="warning" size={26} /></div>
          {unavailable ? (
            <p>{t("cloud_registration.unavailable_hint")}</p>
          ) : (
            <>
              <p>{t("cloud_registration.invalid_resend_hint")}</p>
              <p>{t("cloud_registration.invalid_sign_in_hint")}</p>
            </>
          )}
        </div>
        {unavailable && onRetry ? (
          <Button className="auth-submit" variant="primary" onClick={onRetry}>
            {t("cloud_registration.unavailable_action")}
          </Button>
        ) : null}
        {!unavailable && onSignIn ? (
          <Button className="auth-submit" variant="primary" onClick={onSignIn}>{t("admin.sign")}</Button>
        ) : null}
      </div>
    </AuthFrame>
  );
}

/** Кадр 07: адрес и аккаунт подтверждены, маршрут назначения ещё не готов. */
export function RegistrationWaiting() {
  return (
    <AuthFrame title={t("cloud_registration.waiting_title")} subtitle={t("cloud_registration.subtitle")} logo="shield" width={420}>
      <div className="auth-card">
        <div className="auth-recovery-sent" role="status">
          <div className="auth-recovery-sent-icon" aria-hidden="true"><LogoSpinner size={28} /></div>
          <p>{t("cloud_registration.waiting_hint")}</p>
        </div>
      </div>
    </AuthFrame>
  );
}
