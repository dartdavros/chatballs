import { createContext, useContext, useState, type ReactNode } from "react";

type SelectedReply = { id: number; author: string; text: string };
type ReplyState = {
  selected: SelectedReply | null;
  select?: (target: SelectedReply) => void;
  clear: (target?: SelectedReply) => void;
};

const ReplyContext = createContext<ReplyState>({ selected: null, clear: () => {} });

export function ConversationReplyProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const [selected, setSelected] = useState<SelectedReply | null>(null);
  return (
    <ReplyContext.Provider value={{
      selected: enabled ? selected : null,
      select: enabled ? setSelected : undefined,
      clear: (target) => setSelected((current) => !target || current === target ? null : current),
    }}>
      {children}
    </ReplyContext.Provider>
  );
}

export function useConversationReply() {
  return useContext(ReplyContext);
}
