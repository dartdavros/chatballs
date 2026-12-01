import { ReplyIcon } from "@chatballs/ui";

export type MessageAuthor = "client" | "operator" | "ai";

export interface MessageReplyTarget {
  id: string | number | null;
  author: MessageAuthor;
  authorName: string;
  text: string;
}

export interface MessageReplyButtonProps {
  target: MessageReplyTarget;
  /** Localized label supplied by the application's dictionary. */
  label: string;
  onReply: (target: MessageReplyTarget) => void;
}

/** The project's reply glyph; geometry and animation come from message styles. */
export function MessageReplyButton({ target, label, onReply }: MessageReplyButtonProps) {
  return (
    <button
      className="cb-message-reply"
      type="button"
      aria-label={label}
      title={label}
      data-message-reply
      onClick={() => onReply(target)}
    >
      <ReplyIcon />
    </button>
  );
}
