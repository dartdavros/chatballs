import type { CSSProperties, ReactNode } from "react";
import { t } from "../../i18n";
import { useResizableWidth } from "../../shared/useResizableWidth";

export function ConversationContextPane({ children, id, open }: {
  children: ReactNode; id: string; open: boolean;
}) {
  const pane = useResizableWidth("conversationContext", { fallback: 320, min: 280, max: 480, edge: "left" });
  return <div id={id} className={`conversation-context-pane ${pane.dragging ? "is-resizing" : ""}`}
    inert={!open} style={{ "--context-width": `${pane.width}px` } as CSSProperties}>
    <div className="pane-resizer is-left" role="separator" aria-orientation="vertical" aria-label={t("conversations.context_panel_width")}
      data-tip={t("profile.drag_resize_double_click_reset")} onPointerDown={pane.onPointerDown} onDoubleClick={pane.reset} />
    <div className="conversation-context-viewport">{children}</div>
  </div>;
}
