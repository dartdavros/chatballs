import { useCallback, useMemo, useState } from "react";
import { api, setActiveOrganization } from "../api/client";
import { acceptServerLanguage } from "../i18n";
import { routeFromPath } from "../router";
import { requestNavigation } from "../shared/navigationGuard";
import type { AuthenticatedUser, SessionUser } from "../types";
import { useRouteNavigation } from "../useRouteNavigation";
import { defaultRoute } from "./access";
import { activateOrganization, clearOrganizationPreference } from "./session";
import { useSessionAccess } from "./useSessionAccess";
import { useSessionNavigation } from "./useSessionNavigation";

export function useWorkspaceSession() {
  const initialRoute = useMemo(() => routeFromPath(window.location.pathname, window.location.search), []);
  const [identity, setIdentity] = useState<AuthenticatedUser | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [organizationPublicId, setOrganizationPublicId] = useState<string | null>(initialRoute.organizationPublicId);
  // Учётная запись с несколькими организациями после входа выбирает, с какой
  // начать. Ссылка на конкретную организацию экран выбора минует.
  const [organizationChoice, setOrganizationChoice] = useState<AuthenticatedUser | null>(null);
  const navigation = useRouteNavigation(initialRoute, organizationPublicId);
  const { navigate } = navigation;

  const activate = useCallback((nextIdentity: AuthenticatedUser, requestedId: string | null) => {
    // Язык приходит уже разрешённым сервером. Если он разошёлся с тем, на
    // котором отрисован экран, страница перезагрузится — иначе половина
    // подписей осталась бы на прежнем языке (см. комментарий в src/i18n).
    acceptServerLanguage(nextIdentity.language);
    const activeUser = activateOrganization(nextIdentity, requestedId);
    setIdentity(nextIdentity);
    setUser(activeUser);
    setOrganizationPublicId(activeUser?.organizationPublicId ?? null);
    setActiveOrganization(activeUser?.organizationPublicId ?? null);
    return activeUser;
  }, []);

  const { sessionLoading, needsSetup, setNeedsSetup } = useSessionNavigation({
    initialRoute, identity, organizationPublicId, activate, applyRouteState: navigation.applyRouteState,
  });


  const openOrganization = useCallback((next: AuthenticatedUser, requestedId: string | null, replace = true) => {
    const active = activate(next, requestedId);
    if (active) navigate(defaultRoute(active), null, replace, active.organizationPublicId);
  }, [navigate, activate]);

  const landAfterAuth = useCallback((next: AuthenticatedUser) => {
    if (!initialRoute.organizationPublicId && next.memberships.length > 1) {
      acceptServerLanguage(next.language);
      setOrganizationChoice(next);
      return;
    }
    openOrganization(next, initialRoute.organizationPublicId);
  }, [initialRoute.organizationPublicId, openOrganization]);

  const refreshIdentity = useCallback((next: AuthenticatedUser) => {
    if (!next.memberships.some(item => item.organizationPublicId === organizationPublicId)) {
      setIdentity(next);
      setUser(null);
      setActiveOrganization(null);
      return;
    }
    activate(next, organizationPublicId);
  }, [organizationPublicId, activate]);
  useSessionAccess(user, identity, refreshIdentity, navigation.route);

  const switchOrganization = useCallback((nextId: string) => {
    if (identity) requestNavigation(() => openOrganization(identity, nextId, false));
  }, [identity, openOrganization]);

  const chooseOrganization = useCallback((id: string) => {
    if (!organizationChoice) return;
    setOrganizationChoice(null);
    openOrganization(organizationChoice, id);
  }, [organizationChoice, openOrganization]);

  const finishOrganizationCreate = useCallback((next: AuthenticatedUser, id: string) => {
    openOrganization(next, id, false);
  }, [openOrganization]);

  const signOut = useCallback(async () => {
    await api("/api/v1/auth/logout/", { method: "POST" }).catch(() => undefined);
    setOrganizationChoice(null);
    setIdentity(null);
    setUser(null);
    setOrganizationPublicId(null);
    setActiveOrganization(null);
    clearOrganizationPreference();
  }, []);

  return {
    identity, user, navigation, sessionLoading, needsSetup, setNeedsSetup, activate, signOut,
    organizationChoice, chooseOrganization, landAfterAuth, refreshIdentity, openOrganization,
    switchOrganization, finishOrganizationCreate,
  };
}
