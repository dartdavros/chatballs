import { useState } from "react";
import { t } from "./i18n";
import type { MessageReplyTarget } from "./widget-ui/messages/MessageReplyButton";

export function useMessageReply() {
  const [target, setTarget] = useState<MessageReplyTarget | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  return {
    target,
    id: typeof target?.id === "number" ? target.id : undefined,
    focusRequest,
    quote: target && { author: target.author === "client" ? t("chat.reply_author_self") : target.authorName, text: target.text },
    select(next: MessageReplyTarget) {
      setTarget(next);
      setFocusRequest((current) => current + 1);
    },
    clear() { setTarget(null); },
    complete(sentTarget: MessageReplyTarget | null) {
      setTarget((current) => current === sentTarget ? null : current);
    },
  };
}
