import { useEffect, useState } from "react";
import { useConversationRuns } from "./conversationContext";
import { ManualActionPicker } from "./ManualActionPicker";

export function useManualActionMenu(conversationTitle?: string) {
  const state = useConversationRuns();
  const conversationId = state?.conversationId ?? null;
  const [openedFor, setOpenedFor] = useState<number | null>(null);
  useEffect(() => setOpenedFor(null), [conversationId]);
  return {
    open: conversationId === null ? undefined : () => setOpenedFor(conversationId),
    busy: Boolean(state?.sheet?.busy),
    overlay: state && conversationId !== null && openedFor === conversationId
      ? <ManualActionPicker key={conversationId} conversationId={conversationId} conversationTitle={conversationTitle}
        onClose={() => setOpenedFor(null)} onSelected={detail => { state.openAction(detail); setOpenedFor(null); }} />
      : null,
  };
}
