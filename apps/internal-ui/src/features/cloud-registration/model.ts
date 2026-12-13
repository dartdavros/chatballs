// Одноразовая ссылка из письма продолжает регистрацию на хосте приложения.
//
// Сам секрет лежит в хеше адреса: он не уходит на сервер с запросом страницы и
// не попадает в журналы прокси, поэтому разбирается в браузере и передаётся
// только служебным запросам модуля регистрации.
import { api } from "../../api/client";

const LINK = /^#?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/i;

export type RegistrationLink = { registrationId: string; token: string };

export function registrationLink(hash: string): RegistrationLink | null {
  const match = LINK.exec(hash.trim());
  return match ? { registrationId: match[1].toLowerCase(), token: match[2] } : null;
}

export type RegistrationPreview = { email: string; loginRequired: boolean };

// Входные поля Link и Signup в API используют snake_case, ответы — camelCase.
export function registrationBody({ registrationId, token }: RegistrationLink, password?: string): string {
  return JSON.stringify({ registration_id: registrationId, token, password });
}

/** Проверка ссылки без погашения: адрес регистрации и наличие учётной записи. */
export function previewRegistration(link: RegistrationLink): Promise<RegistrationPreview> {
  return api<RegistrationPreview>("/api/v1/auth/registration/preview/", {
    method: "POST",
    body: registrationBody(link),
  });
}

export type RegistrationStep = { registrationId: string; nextPath: string | null };

/** Новый аккаунт: пароль задаётся здесь же, вход происходит сразу. */
export function signUpRegistration(link: RegistrationLink, password: string): Promise<RegistrationStep> {
  return api<RegistrationStep>("/api/v1/auth/registration/signup/", {
    method: "POST",
    body: registrationBody(link, password),
  });
}

/** Существующий аккаунт: подтверждение действующей сессией. */
export function confirmRegistration(link: RegistrationLink): Promise<RegistrationStep> {
  return api<RegistrationStep>("/api/v1/auth/registration/confirm/", {
    method: "POST",
    body: registrationBody(link),
  });
}

/** Повторное открытие письма и ожидание готовности рабочего пространства. */
export function resumeRegistration(registrationId: string): Promise<RegistrationStep> {
  return api<RegistrationStep>("/api/v1/auth/registration/resume/", {
    method: "POST",
    body: JSON.stringify({ registration_id: registrationId }),
  });
}

/**
 * Куда ведёт ответ служебного API.
 *
 * Погашенная и истёкшая ссылка снаружи неразличимы (обе дают 404), поэтому
 * кадр у них один. Всё непредусмотренное считается сбоем сервиса, а не
 * приговором ссылке: обещать «ссылка не подходит» из-за пятисотой ошибки
 * значило бы соврать человеку о причине.
 */
export type RegistrationFailure = "invalid" | "unavailable" | "signed_in_as_another";

export function registrationFailure(status: number): RegistrationFailure {
  if (status === 404) return "invalid";
  if (status === 409) return "signed_in_as_another";
  return "unavailable";
}
