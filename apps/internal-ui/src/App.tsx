import { requestNavigation } from "./shared/navigationGuard";
import { ConfigProvider } from "antd";
import enUS from "antd/locale/en_US";
import ruRU from "antd/locale/ru_RU";
import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";

import { buildTheme } from "@chatballs/ui";

import { applyAppearance, DEFAULT_ACCENT, subscribeToSystemTheme, systemThemeIsDark } from "./shared/appearance";

import { language } from "./i18n";
import { canAccess, defaultRoute } from "./auth/access";
import { useWorkspaceSession } from "./auth/useWorkspaceSession";
import { Workspace } from "./layout/Workspace";
import { AuthChangePassword, AuthChooseOrganization, AuthJoin, AuthJoinGuest, AuthLogin, AuthPasswordRecovery, AuthResetPassword, AuthSetup, AuthTotpCode, AuthTotpSetup } from "./features/auth/AuthScreens";
import { CloudRegistration } from "./features/cloud-registration/CloudRegistration";
import { CloudRegistrationContinue } from "./features/cloud-registration/CloudRegistrationContinue";
import { registrationLink } from "./features/cloud-registration/model";
import { pathFromRoute } from "./router";
import { LoadingScreen, PermissionScreen } from "./shared/ui";
import type { AuthChallenge, AuthenticatedUser } from "./types";

export function App() {
  const {
    identity, user, navigation, sessionLoading, needsSetup, setNeedsSetup, activate, signOut,
    organizationChoice, chooseOrganization, landAfterAuth, refreshIdentity, openOrganization,
    switchOrganization, finishOrganizationCreate,
  } = useWorkspaceSession();
  const { navigate } = navigation;
  const appearanceTheme = identity?.uiTheme ?? "SYSTEM";
  const appearanceAccent = identity?.uiAccent || DEFAULT_ACCENT;
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, systemThemeIsDark);
  const dark = appearanceTheme === "DARK" || (appearanceTheme === "SYSTEM" && systemDark);
  useLayoutEffect(() => {
    applyAppearance(dark, appearanceAccent);
  }, [dark, appearanceAccent]);
  const antdTheme = useMemo(
    () => buildTheme(dark, appearanceAccent),
    [dark, appearanceAccent],
  );
  // Свои строки antd — «Нет данных», подписи пагинации, календарь — берёт из
  // собственных каталогов, и без locale остаётся английским посреди русского
  // экрана. Язык здесь уже окончательный: смена приходит перезагрузкой.
  const antdLocale = language() === "en" ? enUS : ruRU;
  const [totpChallenge, setTotpChallenge] = useState<AuthChallenge | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [resetting, setResetting] = useState(() => window.location.pathname === "/reset-password");
  // Ссылка из письма-приглашения (/join?token=…): токен запоминается до входа
  // и принимается, как только известна учётная запись.
  const [joinToken, setJoinToken] = useState<string | null>(
    () => (window.location.pathname === "/join" ? new URLSearchParams(window.location.search).get("token") : null),
  );
  // До входа ссылка ведёт либо на форму создания пароля (учётной записи ещё
  // нет), либо на обычный вход — это решает предпросмотр приглашения.
  const [joinNeedsLogin, setJoinNeedsLogin] = useState(false);
  // Ссылка из письма облачной регистрации (/cloud/register#<id>.<token>)
  // продолжает регистрацию на этом хосте: выбор тарифа сделан на сайте, а здесь
  // владелец задаёт пароль или входит и попадает в рабочее пространство.
  const registration = useMemo(() => registrationLink(window.location.hash), []);
  const [registrationNeedsLogin, setRegistrationNeedsLogin] = useState(false);
  const [registrationConfirmed, setRegistrationConfirmed] = useState(false);

  const finishJoin = useCallback((next: AuthenticatedUser, organizationId: string) => {
    setJoinToken(null);
    openOrganization(next, organizationId);
  }, [openOrganization]);

  const joinUseLogin = useCallback(() => setJoinNeedsLogin(true), []);

  // Продолжение облачной регистрации. После задания пароля сессия уже создана,
  // поэтому дальше нужен только ожидающий экран: маршрут назначения вернёт
  // служебный модуль, когда условия организации будут применены.
  const registrationUseLogin = useCallback(() => setRegistrationNeedsLogin(true), []);
  const registrationSignedIn = useCallback((nextIdentity: AuthenticatedUser) => {
    activate(nextIdentity, null);
  }, [activate]);
  const registrationSignedUp = useCallback((nextPath: string | null) => {
    if (nextPath) { window.location.assign(nextPath); return; }
    setRegistrationConfirmed(true);
  }, []);
  const registrationSignIn = useCallback(async () => {
    await signOut();
    setRegistrationConfirmed(false);
    setRegistrationNeedsLogin(true);
  }, [signOut]);
  const registrationFinished = useCallback((nextPath: string) => { window.location.assign(nextPath); }, []);

  const cancelJoin = useCallback(() => {
    setJoinToken(null);
    if (user) navigate(defaultRoute(user), null, true, user.organizationPublicId);
  }, [navigate, user]);

  function logout() {
    requestNavigation(() => {
      void signOut().then(() => {
        setTotpChallenge(null);
        navigate("chat", null, true, null);
      });
    });
  }

  if (resetting) {
    return (
      <ConfigProvider theme={antdTheme} locale={antdLocale}>
        <AuthResetPassword onDone={() => { setResetting(false); window.history.replaceState({}, "", pathFromRoute("chat")); }} />
      </ConfigProvider>
    );
  }

  // Ссылка из письма ведёт на этот хост и важнее обычного порядка входа: пока
  // она открыта, приложение доводит регистрацию до рабочего пространства.
  if (registration) {
    return (
      <ConfigProvider theme={antdTheme} locale={antdLocale}>
        {sessionLoading ? (
          <LoadingScreen />
        ) : identity || registrationConfirmed ? (
          <CloudRegistrationContinue
            link={registration}
            alreadyConfirmed={registrationConfirmed}
            onSignIn={registrationSignIn}
            onFinished={registrationFinished}
          />
        ) : !registrationNeedsLogin ? (
          <CloudRegistration link={registration} onUseLogin={registrationUseLogin} onRegistered={registrationSignedUp} />
        ) : recovering ? (
          <AuthPasswordRecovery onBackToLogin={() => setRecovering(false)} />
        ) : totpChallenge ? (
          <AuthTotpCode challenge={totpChallenge} onVerified={(nextUser) => { setTotpChallenge(null); registrationSignedIn(nextUser); }} />
        ) : (
          <AuthLogin onLogin={registrationSignedIn} onTotpChallenge={setTotpChallenge} onRecover={() => setRecovering(true)} />
        )}
      </ConfigProvider>
    );
  }

  if (sessionLoading) return <ConfigProvider theme={antdTheme} locale={antdLocale}><LoadingScreen /></ConfigProvider>;

  return (
    <ConfigProvider theme={antdTheme} locale={antdLocale}>
      {totpChallenge ? (
        <AuthTotpCode challenge={totpChallenge} onVerified={(nextUser) => { setTotpChallenge(null); landAfterAuth(nextUser); }} />
      ) : organizationChoice ? (
        <AuthChooseOrganization identity={organizationChoice} onChoose={chooseOrganization} onLogout={logout} />
      ) : !identity ? (
        joinToken && !joinNeedsLogin && !needsSetup ? (
          <AuthJoinGuest token={joinToken} onUseLogin={joinUseLogin} onRegistered={finishJoin} />
        ) : needsSetup ? (
          <AuthSetup onDone={(nextUser) => { setNeedsSetup(false); landAfterAuth(nextUser); }} />
        ) : recovering ? (
          <AuthPasswordRecovery onBackToLogin={() => setRecovering(false)} />
        ) : (
          <AuthLogin onLogin={landAfterAuth} onTotpChallenge={setTotpChallenge} onRecover={() => setRecovering(true)} />
        )
      ) : joinToken ? (
        <AuthJoin token={joinToken} onAccepted={finishJoin} onBack={cancelJoin} />
      ) : !user ? (
        <PermissionScreen onReturn={logout} />
      ) : user.mustChangePassword ? (
        <AuthChangePassword user={user} onChanged={landAfterAuth} />
      ) : (user.totpRequired || user.totpSetupRequested) && !user.totpEnabled ? (
        <AuthTotpSetup onConfirmed={refreshIdentity}
          onCancel={user.totpRequired ? logout : () => refreshIdentity({ ...identity, totpSetupRequested: false })} />
      ) : !canAccess(user, navigation.route, navigation.selectedSettingsSection) ? (
        <PermissionScreen onReturn={() => navigate(defaultRoute(user), null, true)} />
      ) : (
        <Workspace key={user.organizationPublicId} user={user} navigation={navigation} logout={logout}
          refreshIdentity={refreshIdentity} switchOrganization={switchOrganization}
          finishOrganizationCreate={finishOrganizationCreate} />
      )}
    </ConfigProvider>
  );
}
