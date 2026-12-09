// Словарь продолжения регистрации из письма (кадры 05–07, design/cloud/01-registration/04-link).
// Подписи полей пароля переиспользуются из общего словаря: форма берётся у
// штатного сброса пароля, и второй набор тех же строк разошёлся бы с ним.
export const cloudRegistrationRu = {
  "cloud_registration.subtitle": "Регистрация в Chatballs Cloud",
  "cloud_registration.checking_title": "Проверка ссылки",
  "cloud_registration.unavailable_heading": "Не удалось проверить ссылку",
  "cloud_registration.unavailable_hint": "Сервис временно недоступен. Попробуйте ещё раз.",
  "cloud_registration.unavailable_action": "Повторить проверку",
  "cloud_registration.checking_action": "Проверяем…",
  "cloud_registration.invalid_title": "Ссылка недействительна",
  "cloud_registration.invalid_subtitle": "Срок действия ссылки истёк или она уже использована.",
  "cloud_registration.invalid_resend_hint": "Чтобы получить новую ссылку, вернитесь во вкладку «Проверьте почту» на устройстве, где вы начали регистрацию, и нажмите «Отправить письмо ещё раз».",
  "cloud_registration.invalid_sign_in_hint": "Если вы уже подтвердили почту, войдите в свой аккаунт.",
  "cloud_registration.password_subtitle": "Задайте новый пароль для входа в Chatballs.",
  "cloud_registration.waiting_title": "Почта подтверждена",
  "cloud_registration.waiting_hint": "Вы перейдёте дальше автоматически. Повторно открывать письмо не нужно.",
} as const;
