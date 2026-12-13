import { useEffect } from "react";
import { api } from "../api/client";
import type { AuthenticatedUser, RouteKey, SessionUser } from "../types";

export function accessChanged(current: AuthenticatedUser, next: AuthenticatedUser) {
  return next.id === current.id && (
    next.totpEnabled !== current.totpEnabled || next.mustChangePassword !== current.mustChangePassword
    || JSON.stringify(next.memberships) !== JSON.stringify(current.memberships)
  );
}

// Refresh navigation, direct routes and page controls together after a change of access.
export function useSessionAccess(
  user: SessionUser | null, identity: AuthenticatedUser | null,
  update: (next: AuthenticatedUser) => void, route: RouteKey,
) {
  const billing = route === "subscription" || route === "subscriptionOrder";
  useEffect(() => {
    if (!user || !identity || user.mustChangePassword || user.totpSetupRequested || (user.totpRequired && !user.totpEnabled)) return;
    const manager = user.role === "OWNER" || user.role === "ADMIN";
    if (manager && user.deliveryMode !== "CLOUD") return;
    const current = identity;
    let pending = false;
    let active = true;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const { user: next } = await api<{ user?: AuthenticatedUser }>("/api/v1/auth/session/");
        if (active && next && accessChanged(current, next)) update(next);
      } catch { /* Resource operations keep enforcing current rights. */ }
      finally { pending = false; }
    }
    void refresh();
    const timer = setInterval(refresh, manager && !billing ? 30000 : 5000);
    window.addEventListener("focus", refresh);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [user, identity, update, billing]);
}
