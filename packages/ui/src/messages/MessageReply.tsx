import "./message-reply.css";

export type MessageQuote = {
  id: number;
  author: "CONTACT" | "OPERATOR" | "AI";
  authorName: string;
  text: string;
  kind: string;
  attachmentName: string;
};

export function ReplyIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="9 17 4 12 9 7" />
      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

type QuoteProps = { author: string; text: string } & (
  { onClear?: never; clearLabel?: never } | { onClear: () => void; clearLabel: string }
);

export function MessageReplyQuote({ author, text, onClear, clearLabel }: QuoteProps) {
  return (
    <div className={onClear ? "message-reply-draft" : undefined}>
      <blockquote className="message-reply-quote">
        <b>{author}</b>
        <span>{text}</span>
      </blockquote>
      {onClear && <button className="message-reply-clear" type="button" aria-label={clearLabel} onClick={onClear}>
        <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor"
          strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" /><path d="m15 9-6 6M9 9l6 6" />
        </svg>
      </button>}
    </div>
  );
}
