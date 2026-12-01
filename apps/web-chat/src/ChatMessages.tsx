import { BotAvatar } from "./BotIcon";
import { useState } from "react";
import { MessageReplyQuote, PreparedMessage } from "@chatballs/ui";
import type { WebMessage } from "./api";
import { ChatProposalDocument } from "./north-wind/ChatProposalDocument";
import { PickupRecommendations } from "./north-wind/PickupRecommendations";
import { VoiceMessage } from "./VoiceMessage";
import { AttachmentContent, type BubbleAttachment } from "./ChatAttachment";
import { formatTime } from "./chatFormat";
import { t } from "./i18n";
import { widgetClasses as classes } from "./widgetClasses";
import { AnswerPlayback } from "./speech/AnswerPlayback";
import type { AnswerPlaybackControl } from "./speech/useAnswerPlayback";
import { MessageLinks } from "./MessageLinks";
import { MessageBubble } from "./widget-ui/messages/MessageBubble";
import { MessageAvatarImage } from "./widget-ui/messages/MessageAvatarImage";
import type { MessageReplyTarget } from "./widget-ui/messages/MessageReplyButton";

export function SystemMessage({ text, neutral = false }: { text: string; neutral?: boolean }) {
  return <div style={{ textAlign: "center", margin: "12px 0" }}><span style={neutral
    ? { display: "inline-block", maxWidth: "92%", padding: "4px 11px", borderRadius: 12, background: "var(--cb-neutral-bg, #eceef2)", fontSize: 11.5, color: "var(--cb-neutral-text, #8c8c8c)", lineHeight: 1.4 }
    : { display: "inline-block", padding: "4px 12px", borderRadius: 20, background: "var(--cb-info-bg, #e6f4ff)", border: "1px solid var(--cb-info-border, #91caff)", fontSize: 11.5, color: "var(--cb-info-text, #0958d9)" }}>{text}</span></div>;
}

/** Строка автора над пузырём: аватар и имя — как на утверждённом образце. */
function AuthorRow({ accent, name, operator, avatarUrl }: { accent: string; name: string; operator: boolean; avatarUrl?: string }) {
  const [failedAvatar, setFailedAvatar] = useState<string>();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
      {operator
        ? <span style={{ width: 32, height: 32, borderRadius: "50%", overflow: "hidden", background: accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flex: "none", fontSize: 11, fontWeight: 600 }}>{avatarUrl && avatarUrl !== failedAvatar ? <img src={avatarUrl} alt="" onError={() => setFailedAvatar(avatarUrl)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : t("chat.operator_initial")}</span>
        : <BotAvatar size={32} accent={accent} />}
      <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--cb-secondary, #595959)" }}>{name}</span>
    </div>
  );
}

export function Bubble({ author, authorName, authorAvatarUrl, agentName, text, accent, time, pendingState, audioUrl, voice, attachment, snapshot, playback, onReply }: { author: "client" | "ai" | "operator"; authorName: string; authorAvatarUrl?: string; agentName?: string; text: string; accent: string; time?: string; pendingState?: boolean; audioUrl?: string; voice?: { messageId: number; durationSeconds?: number }; attachment?: BubbleAttachment; snapshot?: Partial<WebMessage>; onReply?: (target: MessageReplyTarget) => void; playback?: { messageId: number; control: AnswerPlaybackControl } }) {
  const at = formatTime(time);
  const content = audioUrl && voice
    ? <VoiceMessage accent={accent} durationSeconds={voice.durationSeconds} light={author === "client"} messageId={voice.messageId} url={audioUrl} />
    : attachment
      ? <AttachmentContent attachment={attachment} text={text} light={author === "client"} />
      : author === "ai" && snapshot?.northWindRecommendations
        ? <PickupRecommendations selection={snapshot.northWindRecommendations} />
      : author === "ai" && snapshot?.northWindDocument
        ? <ChatProposalDocument document={snapshot.northWindDocument} text={text} />
      : author === "ai" && snapshot && (snapshot.formatVersion !== undefined || snapshot.presentation !== undefined)
        ? <PreparedMessage content={{ ...snapshot, text }} title={t("chat.formatted_message")}
          renderText={plainText => <MessageLinks text={plainText} />} /> : <MessageLinks text={text} />;
  const operator = author === "operator";
  const quote = snapshot?.replyQuote;
  const prepared = author === "ai" && snapshot && (snapshot.northWindRecommendations || snapshot.northWindDocument || snapshot.formatVersion !== undefined || snapshot.presentation !== undefined);
  return (
    <MessageBubble
      id={snapshot?.id}
      author={author}
      authorName={operator ? authorName || t("chat.specialist") : authorName}
      text={text}
      replyText={text || attachment?.name || t(snapshot?.kind === "voice" ? "chat.voice_message" : "chat.message")}
      accent={accent}
      contentKind={audioUrl ? "voice" : attachment ? "attachment" : prepared ? "prepared" : "text"}
      avatar={operator
        ? <MessageAvatarImage url={authorAvatarUrl} fallback={t("chat.operator_initial")} />
        : <BotAvatar size={32} accent={accent} />}
      time={pendingState ? t("chat.sending_lower") : at}
      playback={playback && <AnswerPlayback control={playback.control} messageId={playback.messageId} text={text} />}
      playbackActive={Boolean(playback && playback.control.state?.messageId === playback.messageId)}
      replyLabel={t("chat.reply")}
      onReply={onReply}
    >
      {quote && <MessageReplyQuote
        author={quote.author === "CONTACT" ? t("chat.reply_author_self")
          : quote.author === "OPERATOR" ? quote.authorName || t("chat.specialist") : quote.authorName || agentName || authorName}
        text={quote.text || quote.attachmentName || t(quote.kind === "voice" ? "chat.voice_message" : "chat.message")}
      />}
      {content}
    </MessageBubble>
  );
}

export function Typing({ accent, authorName }: { accent: string; authorName: string }) {
  return (
    <div style={{ marginBottom: 6 }}>
      <AuthorRow accent={accent} name={authorName} operator={false} />
      <div className={classes.bubble + " " + classes.bubbleAgent} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
        <span style={{ fontSize: 12.5, color: "var(--cb-neutral-text, #8c8c8c)" }}>{t("chat.typing")}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
          {[0, 0.2, 0.4].map((delay) => <span key={delay} style={{ width: 6, height: 6, borderRadius: "50%", background: accent, animation: `wcTyping 1.2s infinite ease-in-out ${delay}s` }} />)}
        </span>
      </div>
    </div>
  );
}
