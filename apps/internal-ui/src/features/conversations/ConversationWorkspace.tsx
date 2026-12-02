import { useCallback, useId, type ReactNode } from "react";
import { CallOverlay } from "./CallOverlay";
import { Composer } from "./Composer";
import { EmailContinuationProvider } from "./EmailContinuationContext";
import { ConversationAccessLost } from "./ConversationAccessLost";
import { ConversationContextPane } from "./ConversationContextPane";
import { ConversationThread } from "./ConversationThread";
import { ConversationReplyProvider } from "./ConversationReplyContext";
import { DialogList } from "./DialogList";
import { PaneToggle } from "../../shared/PaneToggle";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { usePanePreference } from "../../shared/usePanePreference";
import { fetchConversation, type ApiConversation, type ConversationCounters } from "./model";
import type { ConversationListItem } from "./types";
import type { DialogScope } from "./workspaceScope";
import { useConversationWorkspace } from "./useConversationWorkspace";
import { t } from "../../i18n";
import { conversationAction } from "./supervision";
import { ConversationRunsProvider } from "../integrations/runs/ConversationRunsProvider";
import { ConversationRunPanel } from "../integrations/runs/ConversationRunPanel";
import "./pane-motion.css";
export type { DialogScope } from "./workspaceScope";
export { scopeLabel } from "./workspaceScope";

export function ConversationWorkspace({ isOwner = false, canDelete = false, retainsReplyAfterTransfer = false, viewerId = null, listTitle, searchPlaceholder, renderContextPanel, mobileHeader, hint, initialConversationId, scope, setScope, counters, showScopeSwitcher = true, onExpandSidebar }: {
  isOwner?: boolean;
  /** Удалять диалоги могут владелец и администратор (то же проверяет сервер). */
  canDelete?: boolean;
  /** Меняет только пояснение: разрешённые действия по-прежнему задаёт API. */
  retainsReplyAfterTransfer?: boolean;
  listTitle?: string;
  searchPlaceholder?: string;
  renderContextPanel: (ctx: { dialog: ConversationListItem | null; detail: ApiConversation | null; applyConversation: (updated: ApiConversation) => void; startCall: ((kind: "AUDIO" | "VIDEO") => void) | null; closeContext: () => void; assignmentTimeoutMinutes?: number }) => ReactNode;
  viewerId?: number | null;
  mobileHeader?: (info: { total: number }) => ReactNode;
  hint?: ReactNode;
  initialConversationId?: number | null;
  // Охват (дерево фильтров) живёт в Shell: у сотрудника им управляет сайдбар,
  // у менеджера — поповер в заголовке списка.
  scope: DialogScope;
  setScope: (scope: DialogScope) => void;
  counters: ConversationCounters | null;
  showScopeSwitcher?: boolean;
  onExpandSidebar?: () => void;
  /** Кто отвечает — для переменных шаблонов ответов. */
}) {
  const {
    listTab, setListTab, sort, setSort, mobileDialogOpen,
    setMobileDialogOpen, search, setSearch,
    selectedId, setSelectedId, detail, detailError, actionError, setActionError,
    settledSearch, list, feed, callController, dialogs, selectedDialog,
    detailLoaded, controlMode, applyUpdated, accessLost, setAccessLost, revocation, clearRevocation,
    onClaim, onRelease, onReturnQueue, onClose, onSpam, onDelete,
  } = useConversationWorkspace({ initialConversationId, scope, counters, viewerId });
  const contextId = useId();
  const narrowContext = useMediaQuery("(max-width: 1024px)");
  const mobileList = useMediaQuery("(max-width: 768px)");
  const [listOpen, setListOpen] = usePanePreference("dialogList", true);
  const listHidden = !listOpen && !mobileList;
  const expandList = listHidden ? () => setListOpen(true) : undefined;
  const [overlayContextOpen, setOverlayContextOpen] = usePanePreference("contact.overlay", false);
  const [dockedContextOpen, setDockedContextOpen] = usePanePreference("contact", true);
  const contextOpen = narrowContext ? overlayContextOpen && (!mobileList || mobileDialogOpen) : dockedContextOpen;
  const setContextOpen = narrowContext ? setOverlayContextOpen : setDockedContextOpen;
  const openRunContext = useCallback(() => setContextOpen(true), [setContextOpen]);

  return (
    <ConversationRunsProvider conversationId={detailLoaded ? detail?.id ?? null : null} openContext={openRunContext}>
    <div className={`sales-dialogs ${contextOpen ? "is-ctx-open" : ""} ${mobileDialogOpen ? "is-mobile-dialog" : ""} ${listHidden ? "is-list-collapsed" : ""}`}>
      <DialogList
        collapsed={listHidden}
        onExpandSidebar={onExpandSidebar}
        viewerId={viewerId}
        sort={sort}
        setSort={setSort}
        onCollapse={() => setListOpen(false)}
        scope={scope}
        counters={counters}
        setScope={setScope}
        showScopeSwitcher={showScopeSwitcher}
        title={listTitle}
        searchPlaceholder={searchPlaceholder}
        dialogs={dialogs}
        total={list.total}
        hasMore={list.hasMore}
        onLoadMore={list.loadMore}
        narrowed={Boolean(settledSearch) || listTab !== "all"}
        listTab={listTab}
        selectedId={selectedId ?? -1}
        search={search}
        errorText={list.errorText}
        setSearch={setSearch}
        setListTab={setListTab}
        setSelectedId={(id) => {
          setAccessLost("");
          setSelectedId(id);
          setMobileDialogOpen(true);
        }}
        mobileHeader={mobileHeader}
        hint={hint}
      />
      {!selectedDialog && (
        <section className="sales-conversation">
          {expandList && (
            <div className="sales-conversation-head">
              <PaneToggle label={t("conversations.show_list")} expanded={false} mirrored onClick={expandList} />
            </div>
          )}
          {accessLost ? <ConversationAccessLost detail={accessLost} onBack={() => setAccessLost("")} />
            : <div className="sales-conversation-empty">{t("conversations.pick_conversation")}</div>}
        </section>
      )}
      {selectedDialog && (
      <EmailContinuationProvider key={selectedDialog.id} id={selectedDialog.id} enabled={selectedDialog.channel === "WEB"} messageIds={feed.rows.flatMap((row) => row.kind === "message" ? [row.message.id] : [])}>
      <ConversationReplyProvider enabled={selectedDialog.channel === "WEB" && detailLoaded && !revocation && controlMode !== "closed" && controlMode !== "assigned"
        && !(detail?.access?.supervised && !detail.access.canControl && controlMode !== "human")}>
      <section className="sales-conversation enter-surface" key={selectedDialog.id}>
        <button className="ctx-backdrop" type="button" aria-label={t("admin.close_panel")} inert={!narrowContext || !contextOpen} onClick={() => setContextOpen(false)} />
        <ConversationThread revocation={revocation} onBack={clearRevocation} retainsReplyAfterTransfer={retainsReplyAfterTransfer} onUpdated={applyUpdated} onRefresh={() => { if (selectedId != null) void fetchConversation(selectedId).then(applyUpdated).catch(() => void list.refresh()); }} controlMode={controlMode} dialog={selectedDialog} detail={detail} feed={feed} isOwner={isOwner} onExpandList={expandList} viewerId={viewerId} onClaim={onClaim} onRelease={onRelease} onClose={onClose} onSpam={onSpam} onReturnQueue={onReturnQueue} canDelete={canDelete} onDelete={onDelete} onDiagnosticError={setActionError} contextOpen={contextOpen} contextId={contextId} onToggleContext={() => setContextOpen(!contextOpen)} onMobileBack={() => setMobileDialogOpen(false)} />
        {!revocation && (detailError || actionError || feed.errorText) && <div className="sales-conversation-error">{detailError || actionError || feed.errorText}</div>}
        <CallOverlay
          open={callController.open}
          dialog={selectedDialog}
          call={callController.call}
          requestedKind={callController.requestedKind}
          access={callController.access}
          errorText={callController.errorText}
          onCallChange={callController.setCall}
          onCancel={() => void callController.cancel()}
          onRetry={() => void callController.retry()}
          onClose={callController.close}
        />
        <Composer
          supervised={detail?.access?.supervised}
          canControl={detail?.access?.canControl ?? false}
          canComment={conversationAction(detail, "conversations.comment")}
          revoked={Boolean(revocation)}
          mode={controlMode}
          channel={selectedDialog?.channel}
          contactId={detail?.contact?.id}
          voiceAllowed={detail?.connection?.voiceMessages ?? false}
          assistanceEnabled={detail?.replyAssistanceEnabled ?? false}
          agentName={detail?.hasAgent ? selectedDialog.agentName : ""}
          loaded={detailLoaded}
          assignedOperatorName={detail?.assignedOperator?.name}
          isParticipant={detail?.access?.isParticipant && !detail.isAssignedToViewer}
          conversationId={selectedId}
          clientName={selectedDialog.name}
          onClaim={onClaim}
          onRelease={onRelease}
          onReturnQueue={onReturnQueue}
          onClose={onClose}
          onSent={() => { void feed.catchUpMessages(); void list.refresh(); }}
          onCommentSaved={() => void feed.catchUpComments()}
        />
      </section>
      </ConversationReplyProvider>
      </EmailContinuationProvider>
      )}
      {selectedDialog && <ConversationContextPane id={contextId} open={contextOpen}><ConversationRunPanel>{renderContextPanel({
        dialog: selectedDialog,
        detail,
        applyConversation: applyUpdated,
        // Звонки — в карточке контакта (решение 5); доступность по точке входа
        // («Настройки → Голосовые и звонки»), почта звонков не поддерживает.
        startCall: detail?.access?.actions.includes("conversations.call") && detail.lifecycle === "OPEN" && (detail.connection?.audioCalls || detail.connection?.videoCalls) ? (kind) => void callController.start(kind) : null,
        // Кадр S2: выдвижная панель закрывается крестиком в её шапке.
        closeContext: () => setContextOpen(false),
        assignmentTimeoutMinutes: counters?.assignmentTimeoutMinutes,
      })}</ConversationRunPanel></ConversationContextPane>}
    </div>
    </ConversationRunsProvider>
  );
}
