import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { canAccess, hasCapability, isManager } from "../auth/access";
import type { useWorkspaceSession } from "../auth/useWorkspaceSession";
import { fetchAgentDirectory } from "../features/agents/model";
import { QueueDockProvider } from "../features/call-queue/QueueDock";
import { IncomingCall } from "../features/conversations/IncomingCall";
import { RealtimeProvider } from "../features/realtime/RealtimeProvider";
import { ErrorScreen } from "../shared/ui";
import type { AppData, EmployeeGroup, SessionUser } from "../types";
import { Shell } from "./Shell";

type Props = Pick<ReturnType<typeof useWorkspaceSession>,
  "navigation" | "refreshIdentity" | "switchOrganization" | "finishOrganizationCreate"
> & { user: SessionUser; logout: () => void };

// The parent keys this subtree by organization, including both directories and the socket.
export function Workspace({ user, navigation, logout, refreshIdentity, switchOrganization, finishOrganizationCreate }: Props) {
  const { navigate } = navigation;
  const [data, setData] = useState<AppData>({ groups: [], agents: [] });
  const [dataError, setDataError] = useState(false);
  const request = useRef(0);

  const loadData = useCallback(async () => {
    const id = ++request.current;
    setDataError(false);
    try {
      const [groups, agents] = await Promise.all([
        isManager(user) ? api<{ items: EmployeeGroup[] }>("/api/v1/company/groups/") : { items: [] },
        canAccess(user, "agents") ? fetchAgentDirectory() : { items: [] },
      ]);
      if (request.current === id) setData({ groups: groups.items, agents: agents.items });
    } catch {
      if (request.current === id) setDataError(true);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
    return () => { request.current++; };
  }, [loadData]);

  if (dataError) return <ErrorScreen retry={loadData} />;
  return (
    <RealtimeProvider><QueueDockProvider>
      <Shell
        navigationVersion={navigation.navigationVersion}
        route={navigation.route}
        setRoute={(nextRoute) => navigate(nextRoute)}
        selectedEmployeeId={navigation.selectedEmployeeId}
        selectedAgentId={navigation.selectedAgentId}
        selectedKnowledgeId={navigation.selectedKnowledgeId}
        selectedConversationId={navigation.selectedConversationId}
        selectedClientId={navigation.selectedClientId}
        openClientRoute={(clientId) => navigate("salesClientDetail", clientId)}
        selectedChannelId={navigation.selectedChannelId}
        openChannelRoute={(channelId) => navigate("agentDetail", channelId)}
        selectedIntegrationId={navigation.selectedIntegrationId}
        openWebIntegrationRoute={(id) => navigate("webIntegrationSettings", id)}
        openServerRoute={(id) => navigate("externalServerSettings", id)}
        openScenarioRoute={(id) => navigate("scenarios", null, false, user.organizationPublicId, new URLSearchParams({ scenario: id }).toString())}
        resolveLegacyIntegrationRoute={(route, id) => navigate(route, id, true, user.organizationPublicId, window.location.search)}
        openServiceConnectionRoute={(id) => navigate("serviceConnection", id)}
        selectedSupportPortalId={navigation.selectedSupportPortalId}
        selectedOrderId={navigation.selectedOrderId}
        openSupportPortalRoute={(portalId) => navigate("supportPortalDetail", portalId)}
        portalSettingsSection={navigation.selectedPortalSection}
        openPortalSettingsRoute={(portalId, section) => navigate("supportPortalSettings", `${portalId}/${section ?? ""}`)}
        settingsSection={navigation.selectedSettingsSection}
        openSettingsRoute={(section) => navigate("settings", section)}
        openEmployeeRoute={(employeeId) => navigate("employeeDetail", employeeId)}
        openAgentRoute={(agentId) => navigate("agentDetail", agentId)}
        openKnowledgeRoute={(knowledgeId) => navigate("knowledgeDetail", knowledgeId)}
        openKnowledgeEditorRoute={(knowledgeId) => (knowledgeId === null ? navigate("knowledgeCreate") : navigate("knowledgeEdit", knowledgeId))}
        openSubscriptionOrder={(orderId) => navigate("subscriptionOrder", orderId)}
        openConversationRoute={(conversationId) => navigate("chat", conversationId)}
        user={user}
        data={data}
        reload={loadData}
        onUserUpdated={refreshIdentity}
        onLogout={logout}
        onSwitchOrganization={switchOrganization}
        onOrganizationCreated={finishOrganizationCreate}
      />
      {hasCapability(user, "conversations.call") && <IncomingCall viewerId={user.id} />}
    </QueueDockProvider></RealtimeProvider>
  );
}
