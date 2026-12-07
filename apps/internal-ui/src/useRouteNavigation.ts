import { useCallback, useState } from "react";

import { pathFromRoute, type RouteState } from "./router";
import { settingsSectionKey } from "./features/settings/sections";
import {
  DEFAULT_PORTAL_SETTINGS_SECTION,
  portalSettingsSectionKey,
} from "./features/support-portals/sections";
import type { RouteKey } from "./types";
import { requestNavigation } from "./shared/navigationGuard";

export function useRouteNavigation(
  initialRoute: RouteState,
  organizationPublicId: string | null,
) {
  const [route, setRoute] = useState<RouteKey>(initialRoute.route);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(initialRoute.employeeId);
  const [selectedAgentId, setSelectedAgentId] = useState(initialRoute.agentId);
  const [selectedKnowledgeId, setSelectedKnowledgeId] = useState(initialRoute.knowledgeId);
  const [selectedConversationId, setSelectedConversationId] = useState<number | null>(initialRoute.conversationId || null);
  const [selectedClientId, setSelectedClientId] = useState(initialRoute.clientId);
  const [selectedChannelId, setSelectedChannelId] = useState(initialRoute.channelId);
  const [selectedIntegrationId, setSelectedIntegrationId] = useState(initialRoute.integrationId);
  const [selectedSupportPortalId, setSelectedSupportPortalId] = useState(initialRoute.supportPortalId);
  const [selectedOrderId, setSelectedOrderId] = useState(initialRoute.orderId);
  const [selectedPortalSection, setSelectedPortalSection] = useState(initialRoute.portalSettingsSection);
  const [selectedSettingsSection, setSelectedSettingsSection] = useState(initialRoute.settingsSection);
  const [navigationVersion, setNavigationVersion] = useState(0);

  const applyRouteState = useCallback((next: RouteState) => {
    setRoute(next.route);
    setSelectedEmployeeId(next.employeeId);
    setSelectedAgentId(next.agentId);
    setSelectedKnowledgeId(next.knowledgeId);
    setSelectedConversationId(next.conversationId || null);
    setSelectedClientId(next.clientId);
    setSelectedChannelId(next.channelId);
    setSelectedIntegrationId(next.integrationId);
    setSelectedSupportPortalId(next.supportPortalId);
    setSelectedOrderId(next.orderId);
    setSelectedPortalSection(next.portalSettingsSection);
    setSelectedSettingsSection(next.settingsSection);
    // В том же маршруте может измениться query или открыться исходный список.
    // Обновление вызывается только после разрешения navigation guard.
    setNavigationVersion((version) => version + 1);
  }, []);

  // У «Настроек» второй аргумент — ключ раздела субменю, а не id сущности.
  const navigate = useCallback((
    nextRoute: RouteKey,
    entityId: number | string | null = null,
    replace = false,
    organizationId: string | null = organizationPublicId,
    search = "",
  ) => {
    const nextState: RouteState = {
      organizationPublicId: organizationId,
      route: nextRoute,
      conversationId: (nextRoute === "qualityAnalysis" || nextRoute === "chat") && typeof entityId === "number" ? entityId : null,
      employeeId: nextRoute === "employeeDetail" && typeof entityId === "number" ? entityId : null,
      agentId: nextRoute === "agentDetail" && typeof entityId === "number" ? entityId : null,
      knowledgeId: (nextRoute === "knowledgeDetail" || nextRoute === "knowledgeEdit") && typeof entityId === "number" ? entityId : null,
      clientId: nextRoute === "salesClientDetail" && typeof entityId === "number" ? entityId : null,
      channelId: null,
      integrationId: (nextRoute === "webIntegrationSettings" || nextRoute === "externalServerSettings" || nextRoute === "legacyIntegrationSettings" || nextRoute === "serviceConnection") && typeof entityId === "number" ? entityId : null,
      supportPortalId: nextRoute === "supportPortalDetail" && typeof entityId === "number"
        ? entityId
        // У настроек портала entityId — «id/раздел»: id портала и ключ раздела.
        : nextRoute === "supportPortalSettings" ? Number(String(entityId).split("/")[0]) || null : null,
      orderId: nextRoute === "subscriptionOrder" && typeof entityId === "string" ? entityId : null,
      portalSettingsSection: nextRoute === "supportPortalSettings"
        ? portalSettingsSectionKey(String(entityId).split("/")[1] ?? "") ?? DEFAULT_PORTAL_SETTINGS_SECTION
        : null,
      settingsSection: nextRoute === "settings" ? settingsSectionKey(String(entityId)) : null,
    };
    requestNavigation(() => {
      applyRouteState(nextState);
      setSelectedConversationId(
        (nextRoute === "chat" || nextRoute === "qualityAnalysis") && typeof entityId === "number" ? entityId : null,
      );
      const nextPath = pathFromRoute(nextRoute, entityId, organizationId, search);
      if (`${window.location.pathname}${window.location.search}` === nextPath) return;
      const method = replace ? "replaceState" : "pushState";
      window.history[method](nextState, "", nextPath);
    });
  }, [applyRouteState, organizationPublicId]);

  return {
    route,
    navigationVersion,
    selectedEmployeeId,
    selectedAgentId,
    selectedKnowledgeId,
    selectedConversationId,
    selectedClientId,
    selectedChannelId,
    selectedIntegrationId,
    selectedSupportPortalId,
    selectedOrderId,
    selectedPortalSection,
    selectedSettingsSection,
    applyRouteState,
    navigate,
  };
}
