import type { SettingsSectionKey } from "../features/settings/sections";
import { hasProductFeature } from "./productFeatures";
import type { RouteKey, SessionUser } from "../types";

// Ролевая модель SPEC-CHATBALLS-0031 §3: OWNER и ADMIN идентичны и видят всё,
// EMPLOYEE работает только в чате. Backend — источник истины (deny-by-default);
// фронтенд лишь скрывает недоступное.

const EMPLOYEE_ROUTES: ReadonlySet<RouteKey> = new Set<RouteKey>([
  "chat",
  "profile",
  "replyTemplates",
]);

export function canManagePlatform(user: SessionUser): boolean {
  return user.deliveryMode !== "CLOUD" && (user.canManagePlatform ?? user.isInstanceAdmin);
}

export function relayAccess(user: SessionUser): "hidden" | "read" | "manage" {
  if (!canManagePlatform(user)) return "hidden";
  return user.isInstanceAdmin ? "manage" : "read";
}

export function isManager(user: SessionUser): boolean {
  return user.role === "OWNER" || user.role === "ADMIN";
}

export function canViewReports(access: { reportCapabilities?: string[] }): boolean {
  return access.reportCapabilities?.includes("reports.view") ?? false;
}

export function hasCapability(user: SessionUser, capability: string): boolean {
  return user.capabilities.includes(capability);
}

export function canViewRuleJournal(user: SessionUser): boolean {
  return isManager(user) || user.role === "SUPERVISOR" && (user.supervisedGroups?.length ?? 0) > 0;
}

export function canCreateOrganization(user: SessionUser): boolean {
  return user.canCreateOrganization === true;
}

export function canOpenSettingsSection(user: SessionUser, section: SettingsSectionKey): boolean {
  if (section === "platform") return canManagePlatform(user);
  if (section === "storage") return user.deliveryMode !== "CLOUD" && user.isInstanceAdmin;
  if (section === "demo") return user.deliveryMode !== "CLOUD";
  if (section === "queue") return hasProductFeature(user, "escalations");
  if (section === "quality") return hasProductFeature(user, "quality_reviews");
  return true;
}

export function canAccess(user: SessionUser, route: RouteKey, section?: SettingsSectionKey | null): boolean {
  if (route === "settings") return isManager(user) && (!section || canOpenSettingsSection(user, section));
  // «Настройки» — настройки организации: только владелец и админ. Личные
  // параметры сотрудника живут на странице «Профиль» (дизайн-базлайн v2).
  if (route === "profile") return true;
  if (route === "organizationCreate") return canCreateOrganization(user);
  if (route === "ruleJournal") return canViewRuleJournal(user);
  // «Подписка» — только владелец и администратор организации, и только в
  // облачной поставке: в self-hosted подписки нет.
  if (route === "subscription") return isManager(user) && user.deliveryMode === "CLOUD";
  if (route === "subscriptionOrder") return isManager(user) && user.deliveryMode === "CLOUD";
  if (route === "supportReports") {
    return canViewReports(user) || (user.deliveryMode === "SELF_HOSTED" && isManager(user));
  }
  if (route === "qualityAnalysis") {
    return hasProductFeature(user, "quality_reviews") && (isManager(user) || user.role === "SUPERVISOR");
  }
  if (isManager(user)) return true;
  return EMPLOYEE_ROUTES.has(route);
}

export function defaultRoute(user: SessionUser): RouteKey {
  return "chat";
}
