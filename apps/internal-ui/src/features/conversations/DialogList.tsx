import { Dropdown } from "antd";
import { useCallback, type CSSProperties, type ReactNode, type UIEvent } from "react";

import { DialogListItem } from "./DialogListItem";
import { QueueDock } from "../call-queue/QueueDock";

import { Icon } from "../../shared/icons";
import { useResizableWidth } from "../../shared/useResizableWidth";

import { scopeLabel, type DialogScope } from "./workspaceScope";
import { DialogScopeSwitcher } from "./DialogScopeSwitcher";
import type { ConversationCounters } from "./model";
import type { ConversationListItem, ListSort, ListTab } from "./types";
import { SearchInput } from "../../shared/ui-controls";
import { PaneToggle } from "../../shared/PaneToggle";
import { PanelIconButton } from "../../shared/PanelIconButton";
import { t } from "../../i18n";

export function DialogList({ title = t("common.conversations"), searchPlaceholder = t("conversations.search_by_contact_or_message"), viewerId = null, scope, counters, setScope, showScopeSwitcher = true, mobileHeader, hint, dialogs, total, hasMore, onLoadMore, narrowed, listTab, selectedId, search, errorText, sort, setSort, onCollapse, onExpandSidebar, collapsed = false, setSearch, setListTab, setSelectedId }: {
  title?: string;
  searchPlaceholder?: string;
  sort: ListSort;
  setSort: (sort: ListSort) => void;
  onCollapse?: () => void;
  onExpandSidebar?: () => void;
  collapsed?: boolean;
  scope: DialogScope;
  counters: ConversationCounters | null;
  setScope: (scope: DialogScope) => void;
  showScopeSwitcher?: boolean;
  mobileHeader?: (info: { total: number }) => ReactNode;
  viewerId?: number | null;
  hint?: ReactNode;
  dialogs: ConversationListItem[];
  // Размер всего охвата с учётом фильтров — считает сервер; dialogs держит лишь
  // загруженное окно.
  total: number;
  hasMore: boolean;
  onLoadMore: () => void;
  /** Список сужен поиском или вкладкой — пустота означает «не найдено». */
  narrowed: boolean;
  listTab: ListTab;
  selectedId: number;
  search: string;
  errorText?: string;
  setSearch: (value: string) => void;
  setListTab: (tab: ListTab) => void;
  setSelectedId: (id: number) => void;
}) {
  // Счётчик ждущих — из счётчиков охвата, а не из загруженного окна.
  const queueCount = counters?.queue ?? 0;
  const onMeCount = counters?.waitingOnMe ?? 0;
  // Лента догружается прокруткой: следующее окно запрашивается на подходе к низу.
  const onScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    if (!hasMore) return;
    const node = event.currentTarget;
    if (node.scrollHeight - node.scrollTop - node.clientHeight < LOAD_TRIGGER_PX) onLoadMore();
  }, [hasMore, onLoadMore]);
  // Ширина списка: тянется за правый край (280–520px), запоминается в браузере.
  const listWidth = useResizableWidth("dialogList", { fallback: 323, min: 280, max: 520 });
  return (
    <section className={`sales-dialog-list ${listWidth.dragging ? "is-resizing" : ""}`} inert={collapsed} data-search-scope data-onboarding-target="chat-list" style={{ "--dialog-list-width": `${listWidth.width}px` } as CSSProperties}>
      <div className="pane-resizer" role="separator" aria-orientation="vertical" aria-label={t("conversations.conversation_list_width")} data-tip={t("profile.drag_resize_double_click_reset")} onPointerDown={listWidth.onPointerDown} onDoubleClick={listWidth.reset} />
      <div className="sales-dialog-list-viewport"><div className="sales-dialog-list-content">
      {mobileHeader?.({ total })}
      <div className="sales-dialog-list-head">
        <div>
          <div className="sales-dialog-list-heading">
            <span className={`dialog-list-sidebar-control ${onExpandSidebar ? "is-visible" : ""}`}
              inert={!onExpandSidebar} aria-hidden={!onExpandSidebar}>
              <PaneToggle label={t("profile.expand_menu")} expanded={false} mirrored onClick={() => onExpandSidebar?.()} />
            </span>
            {showScopeSwitcher
            ? <DialogScopeSwitcher scope={scope} counters={counters} setScope={setScope} fallbackTitle={title} total={total} viewerId={viewerId} />
            : <h2 className="sales-dialog-list-title">{scope.kind === "all" ? title : scopeLabel(scope)}<small>{total}</small></h2>}
          </div>
          <span className="sales-dialog-list-tools">
            <Dropdown
              trigger={["click"]}
              placement="bottomRight"
              overlayClassName="app-dropdown"
              menu={{
                items: [
                  { key: "activity", label: <button type="button" className={sort === "activity" ? "is-checked" : ""} onClick={() => setSort("activity")}>{t("conversations.by_last_message")}</button> },
                  { key: "waiting", label: <button type="button" className={sort === "waiting" ? "is-checked" : ""} onClick={() => setSort("waiting")}>{t("conversations.by_waiting_time")}</button> },
                ],
              }}
            >
              <PanelIconButton icon="sort" label={t("conversations.sorting")}
                tip={t(sort === "activity" ? "conversations.sorting_by_last_message" : "conversations.sorting_by_waiting_time")} />
            </Dropdown>
            {onCollapse && <PaneToggle label={t("conversations.hide_list")} expanded onClick={onCollapse} />}
          </span>
        </div>
        <SearchInput className="sales-dialog-search" placeholder={searchPlaceholder} value={search} onChange={setSearch} hotkey="/" />
      </div>
      <div className="sales-dialog-tabs">
        <DialogTab active={listTab === "all"} onClick={() => setListTab("all")}>{t("common.all")}</DialogTab>
        <DialogTab active={listTab === "mine"} onClick={() => setListTab("mine")}>{t("conversations.mine")}</DialogTab>
        <DialogTab active={listTab === "queue"} onClick={() => setListTab("queue")}>{t("conversations.common_queue")}{queueCount > 0 && <b>{queueCount}</b>}</DialogTab>
        <DialogTab active={listTab === "onMe"} onClick={() => setListTab("onMe")}>{t("conversations.on_me")}{onMeCount > 0 && <b>{onMeCount}</b>}</DialogTab>
      </div>
      {/* Что значат две вкладки ожидания — прямо там, где их выбирают. */}
      {(listTab === "queue" || listTab === "onMe") && (
        <div className="sales-dialog-tabs-note">{t("conversations.queue_tabs_note")}</div>
      )}
      {hint && <div className="notice-anchor">{hint}</div>}
      <div className="sales-dialog-list-body" onScroll={onScroll}>
        {errorText && <div className="sales-wait-note sales-load-error">{errorText}</div>}
        {/* Кадр S1: пустой список без призыва к действию. Под фильтром и
            поиском показывается, что ничего не нашлось, а не что диалогов нет. */}
        {!errorText && dialogs.length === 0 && (
          <div className="sales-dialog-list-empty">
            <span><Icon name={narrowed ? "search" : "message"} size={20} /></span>
            <p>{narrowed ? t("conversations.no_conversations_found") : t("conversations.conversations_appear_once_customers_write")}</p>
          </div>
        )}
        {dialogs.map((dialog) => <DialogListItem dialog={dialog} active={dialog.id === selectedId} setSelectedId={setSelectedId} key={dialog.id} />)}
      </div>
      {!collapsed && <QueueDock />}
      </div></div>
    </section>
  );
}

// Ближе этого к низу списка — запрашиваем следующее окно.
const LOAD_TRIGGER_PX = 320;

function DialogTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button className={active ? "active" : ""} onClick={onClick}>{children}</button>;
}

const PRIORITY_TITLE: Record<string, string> = { HIGH: t("conversations.high"), MEDIUM: t("conversations.medium"), LOW: t("conversations.low") };
const PRIORITY_ON: Record<string, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };
const PRIORITY_COLOR: Record<string, string> = { HIGH: "#ff4d4f", MEDIUM: "#fa8c16", LOW: "var(--primary)" };

export function PriorityBars({ priority, placeholder = false }: { priority: "HIGH" | "MEDIUM" | "LOW" | "NONE"; placeholder?: boolean }) {
  if (priority === "NONE" && !placeholder) return null;
  const on = PRIORITY_ON[priority] ?? 0;
  const color = PRIORITY_COLOR[priority];
  return (
    <span className="sales-priority-bars" data-tip={PRIORITY_TITLE[priority]}>
      {[5, 8, 11].map((height, index) => (
        <i key={height} style={{ height, background: index < on ? color : "var(--n-7)" }} />
      ))}
    </span>
  );
}
