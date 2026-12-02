import type { CSSProperties, ReactNode } from "react";
import { MessageReplyButton, type MessageAuthor, type MessageReplyTarget } from "./MessageReplyButton";
import { useContentFit } from "./useContentFit";

export type MessageContentKind = "text" | "voice" | "attachment" | "prepared";

export interface MessageBubbleProps {
  id?: string | number | null;
  author: MessageAuthor;
  /** Resolved display name, including the application's localized fallback. */
  authorName: string;
  /** Original plain text for measuring and the reply target. */
  text: string;
  replyText?: string;
  accent: string;
  contentKind: MessageContentKind;
  /** Reuse MessageLinks, VoiceMessage, AttachmentContent or PreparedMessage here. */
  children: ReactNode;
  /** Incoming author content: existing BotAvatar or MessageAvatarImage. */
  avatar?: ReactNode;
  /** Existing formatted timestamp or localized pending label for client messages. */
  time?: ReactNode;
  /** Existing AnswerPlayback component; no audio implementation is duplicated. */
  playback?: ReactNode;
  playbackActive?: boolean;
  replyLabel: string;
  onReply?: (target: MessageReplyTarget) => void;
}

/** Message shell matching the final preview; application rendering stays in slots. */
export function MessageBubble({
  id = null, author, authorName, text, replyText = text, accent, contentKind, children,
  avatar, time, playback, playbackActive = false, replyLabel, onReply
}: MessageBubbleProps) {
  const client = author === "client";
  const operator = author === "operator";
  const fitText = contentKind === "text";
  const bubbleRef = useContentFit({ enabled: fitText, text, author, playbackActive });
  const bubbleClass = [
    "cb-bubble",
    client ? "cb-bubble--client" : "cb-bubble--agent",
    operator ? "cb-bubble--operator" : "",
    contentKind === "voice" ? "cb-bubble--audio" : ""
  ].filter(Boolean).join(" ");
  const accentStyle = { "--cb-accent": accent } as CSSProperties;

  return (
    <div
      className={`cb-message cb-message-v2${client ? " cb-message--client" : ""}`}
      tabIndex={onReply && id !== null ? -1 : undefined}
      onPointerUp={onReply && id !== null ? event => {
        if (event.pointerType === "touch" && !(event.target as Element).closest("button,a,input,audio,video")) {
          event.currentTarget.focus({ preventScroll: true });
        }
      } : undefined}
      data-message-author={author}
    >
      <div className="cb-message-content cb-message-stack">
        <div className="cb-message-bubble-anchor" data-message-bubble-anchor>
          {!client && (
            <span
              className={`cb-message-avatar${operator ? " is-operator" : ""}`}
              data-message-avatar
              aria-hidden="true"
              style={operator ? { background: accent } : undefined}
            >
              {avatar}
            </span>
          )}
          <div
            ref={bubbleRef}
            className={bubbleClass}
            data-fit-message-text={fitText ? true : undefined}
            style={client ? accentStyle : undefined}
          >
            {children}
            {!client && playback}
          </div>
          {id !== null && onReply && <MessageReplyButton
            target={{ author, authorName, text: replyText, id }}
            label={replyLabel}
            onReply={onReply}
          />}
        </div>
        {client
          ? <div className="cb-message-time">{time}</div>
          : <div className="cb-message-name" data-message-name>{authorName}</div>}
      </div>
    </div>
  );
}
