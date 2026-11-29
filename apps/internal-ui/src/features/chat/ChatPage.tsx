import { useEffect, useState, type ReactNode } from "react";

import { isManager } from "../../auth/access";
import { ChatMobileHeader } from "../../layout/ChatMobileHeader";
import { Hint } from "../../shared/Hint";
import { PaneToggle } from "../../shared/PaneToggle";

import { ConversationWorkspace, type DialogScope } from "../conversations/ConversationWorkspace";
import { fetchChatDirectory, type ApiConversation, type ChatDirectory, type ConversationCounters } from "../conversations/model";
import type { ConversationListItem } from "../conversations/types";
import { ClientContext } from "../sales/dialogs/context/ClientContext";
import { HistoryContext } from "../sales/dialogs/context/HistoryContext";
import type { EmployeeGroupRef, RouteKey, SessionUser } from "../../types";
import { t } from "../../i18n";

// Единый «Чат» (дизайн-базлайн v2 §8.1): один экран для всех диалогов
// организации. Контекст-панель сама выбирает представление по источнику
// identity диалога: sales-контакт или verified support-снапшот.

type ChatRightTab = "client" | "history";

export function ChatPage({
  initialConversationId,
  user,
  scope,
  setScope,
  counters,
  showScopeSwitcher,
  setRoute,
  onLogout,
  onOpenMenu,
  onExpandSidebar,
}: {
  initialConversationId?: number | null;
  user: SessionUser;
  scope: DialogScope;
  setScope: (scope: DialogScope) => void;
  counters: ConversationCounters | null;
  showScopeSwitcher: boolean;
  setRoute: (route: RouteKey) => void;
  onLogout: () => void;
  onOpenMenu: () => void;
  onExpandSidebar?: () => void;
}) {
  const [rightTab, setRightTab] = useState<ChatRightTab>("client");
  const [directory, setDirectory] = useState<ChatDirectory>({ groups: [], employees: [] });
  useEffect(() => {
    let cancelled = false;
    fetchChatDirectory().then((payload) => { if (!cancelled) setDirectory(payload); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [user.organizationPublicId]);
  return (
    <ConversationWorkspace
      isOwner={isManager(user)}
      canDelete={isManager(user)}
      retainsReplyAfterTransfer={isManager(user)}
      initialConversationId={initialConversationId}
      scope={scope}
      setScope={setScope}
      counters={counters}
      showScopeSwitcher={showScopeSwitcher}
      onExpandSidebar={onExpandSidebar}
      mobileHeader={({ total }) => <ChatMobileHeader user={user} scope={scope} total={total} setRoute={setRoute} onLogout={onLogout} onOpenMenu={onOpenMenu} />}
      hint={showScopeSwitcher
        ? <Hint id="chat-visibility">{t("admin.see_every_conversation_organization_operators")}</Hint>
        : undefined}
      viewerId={user.id}
      renderContextPanel={({ dialog, detail, applyConversation, startCall, closeContext, assignmentTimeoutMinutes }) => (
        <ChatContextPanel
          rightTab={rightTab}
          setRightTab={setRightTab}
          dialog={dialog}
          detail={detail}
          groups={directory.groups}
          applyConversation={applyConversation}
          startCall={startCall}
          closeContext={closeContext}
          viewerId={user.id}
          assignmentTimeoutMinutes={assignmentTimeoutMinutes}
        />
      )}
    />
  );
}

function ChatContextPanel({
  rightTab,
  setRightTab,
  dialog,
  detail,
  groups,
  applyConversation,
  startCall,
  closeContext,
  viewerId,
  assignmentTimeoutMinutes,
}: {
  rightTab: ChatRightTab;
  setRightTab: (tab: ChatRightTab) => void;
  dialog: ConversationListItem | null;
  detail: ApiConversation | null;
  groups: Array<EmployeeGroupRef & { color?: string }>;
  applyConversation: (updated: ApiConversation) => void;
  startCall: ((kind: "AUDIO" | "VIDEO") => void) | null;
  closeContext: () => void;
  viewerId: number;
  assignmentTimeoutMinutes?: number;
}) {
  return (
    <section className="sales-context">
      <div className="sales-context-tabs">
        <RightTabButton active={rightTab === "client"} onClick={() => setRightTab("client")}>{t("common.contact")}</RightTabButton>
        <RightTabButton active={rightTab === "history"} onClick={() => setRightTab("history")}>{t("common.history")}</RightTabButton>
        <PaneToggle className="ctx-close" label={t("admin.close_panel")} expanded mirrored onClick={closeContext} />
      </div>
      <div className="sales-context-body">
        {rightTab === "client" && (
          <ClientContext dialog={dialog} detail={detail} groups={groups} applyConversation={applyConversation} startCall={startCall} viewerId={viewerId} assignmentTimeoutMinutes={assignmentTimeoutMinutes} />
        )}
        {rightTab === "history" && <HistoryContext detail={detail} />}
      </div>
    </section>
  );
}

function RightTabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button className={active ? "active" : ""} onClick={onClick}>{children}</button>;
}
