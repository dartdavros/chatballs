// English catalog for the e-mail registration continuation (frames 05–07).
// Password field labels stay in the shared catalog: the form mirrors the
// standard password reset, and a second copy of the same strings would drift.
export const cloudRegistrationEn = {
  "cloud_registration.subtitle": "Chatballs Cloud registration",
  "cloud_registration.checking_title": "Checking the link",
  "cloud_registration.unavailable_heading": "The link could not be checked",
  "cloud_registration.unavailable_hint": "The service is temporarily unavailable. Try again.",
  "cloud_registration.unavailable_action": "Check again",
  "cloud_registration.checking_action": "Checking…",
  "cloud_registration.invalid_title": "This link is not valid",
  "cloud_registration.invalid_subtitle": "The link has expired or has already been used.",
  "cloud_registration.invalid_resend_hint": "To get a new link, return to the “Check your e-mail” tab on the device where you started the registration and press “Send the e-mail again”.",
  "cloud_registration.invalid_sign_in_hint": "If you have already confirmed your e-mail, sign in to your account.",
  "cloud_registration.password_subtitle": "Set a new password to sign in to Chatballs.",
  "cloud_registration.waiting_title": "E-mail confirmed",
  "cloud_registration.waiting_hint": "You will be taken further automatically. There is no need to open the e-mail again.",
} as const;
