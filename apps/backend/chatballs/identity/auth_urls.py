from django.urls import path

from chatballs.identity import auth
from chatballs.identity.auth.registration import (
    RegistrationConfirm,
    RegistrationPreview,
    RegistrationResume,
    RegistrationSignup,
)

urlpatterns = [
    path("registration/preview/", RegistrationPreview.as_view()),
    path("registration/signup/", RegistrationSignup.as_view()),
    path("registration/confirm/", RegistrationConfirm.as_view()),
    path("registration/resume/", RegistrationResume.as_view()),
    path("session/", auth.SessionView.as_view(), name="auth-session"),
    path("login/", auth.LoginView.as_view(), name="auth-login"),
    path("logout/", auth.LogoutView.as_view(), name="auth-logout"),
    path("password-reset/request/", auth.PasswordResetRequestView.as_view(), name="auth-password-reset-request"),
    path("password-reset/validate/", auth.PasswordResetValidateView.as_view(), name="auth-password-reset-validate"),
    path("password-reset/confirm/", auth.PasswordResetConfirmView.as_view(), name="auth-password-reset-confirm"),
    path("profile/update/", auth.ProfileUpdateView.as_view(), name="auth-profile-update"),
    path("profile/appearance/", auth.ProfileAppearanceView.as_view(), name="auth-profile-appearance"),
    path("profile/language/", auth.ProfileLanguageView.as_view(), name="auth-profile-language"),
    path("profile/avatar/", auth.ProfileAvatarView.as_view(), name="auth-profile-avatar"),
    path("profile/password/", auth.ProfilePasswordView.as_view(), name="auth-profile-password"),
    path("profile/totp/start/", auth.ProfileTotpStartView.as_view(), name="auth-profile-totp-start"),
    path("profile/totp/disable/", auth.ProfileTotpDisableView.as_view(), name="auth-profile-totp-disable"),
    path("profile/sessions/", auth.ProfileSessionsView.as_view(), name="auth-profile-sessions"),
    path("profile/sessions/revoke-other/", auth.ProfileRevokeOtherSessionsView.as_view(), name="auth-profile-revoke-other-sessions"),
    path("change-temporary-password/", auth.ChangeTemporaryPasswordView.as_view(), name="auth-change-temp-password"),
    path("totp/setup/", auth.TotpSetupView.as_view(), name="auth-totp-setup"),
    path("totp/confirm/", auth.TotpConfirmView.as_view(), name="auth-totp-confirm"),
    path("totp/verify/", auth.TotpVerifyView.as_view(), name="auth-totp-verify"),
    path("invitations/accept/", auth.InvitationAcceptView.as_view(), name="auth-invitation-accept"),
    path("invitations/preview/", auth.InvitationPreviewView.as_view(), name="auth-invitation-preview"),
    path("invitations/register/", auth.InvitationRegisterView.as_view(), name="auth-invitation-register"),
]
