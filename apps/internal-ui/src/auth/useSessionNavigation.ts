import { useEffect, useState } from "react";

import { api } from "../api/client";
import { acceptServerLanguage } from "../i18n";
import { pathFromRouteState, routeFromPath, type RouteState } from "../router";
import { requestHistoryNavigation } from "../shared/navigationGuard";
import type { AuthenticatedUser, SessionUser } from "../types";

type SessionResponse = { authenticated: boolean; user?: AuthenticatedUser; language?: string };
type SessionNavigation = {
  initialRoute: RouteState;
  identity: AuthenticatedUser | null;
  organizationPublicId: string | null;
  activate: (identity: AuthenticatedUser, requestedId: string | null) => SessionUser | null;
  applyRouteState: (route: RouteState) => void;
};

function canonicalize(route: RouteState, organizationId: string | null) {
  const path = pathFromRouteState(route, organizationId, window.location.search) + window.location.hash;
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== path) {
    window.history.replaceState(window.history.state, "", path);
  }
}

export function useSessionNavigation({
  initialRoute, identity, organizationPublicId, activate, applyRouteState,
}: SessionNavigation) {
  const [sessionLoading, setSessionLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function restore() {
      const session = await api<SessionResponse>("/api/v1/auth/session/", { signal });
      // Повторное подключение эффекта не должно вернуть первый адрес поверх
      // перехода, который пользователь уже совершил в новой сессии.
      if (signal.aborted) return;
      if (session.authenticated && session.user) {
        const active = activate(session.user, initialRoute.organizationPublicId);
        if (active) canonicalize(initialRoute, active.organizationPublicId);
        return;
      }
      if (!session.authenticated) acceptServerLanguage(session.language);
      const setup = await api<{ needsSetup: boolean }>("/api/v1/setup/", { signal });
      if (!signal.aborted) setNeedsSetup(setup.needsSetup);
    }

    void restore().catch(() => undefined).finally(() => {
      if (!signal.aborted) setSessionLoading(false);
    });
    return () => controller.abort();
  }, [initialRoute, activate]);

  useEffect(() => {
    const onPopState = () => {
      const nextRoute = routeFromPath(window.location.pathname, window.location.search);
      requestHistoryNavigation(() => {
        if (identity && nextRoute.organizationPublicId !== organizationPublicId) {
          activate(identity, nextRoute.organizationPublicId);
        }
        applyRouteState(nextRoute);
        canonicalize(nextRoute, nextRoute.organizationPublicId);
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [identity, applyRouteState, organizationPublicId, activate]);

  return { sessionLoading, needsSetup, setNeedsSetup };
}
