import { Loader, MessageReplyQuote } from "@chatballs/ui";
import { useEffect, useRef } from "react";
import type { useVoiceRecorder } from "./useVoiceRecorder";
import { formatBytes } from "./chatFormat";
import { t } from "./i18n";
import { widgetClasses as classes } from "./widgetClasses";
import { DictationStatus, type ComposerDictation } from "./speech/DictationStatus";
import { ComposerPrimaryAction } from "./widget-ui/composer/ComposerActions";
import { ComposerInputRow } from "./widget-ui/composer/ComposerInputRow";
import { VoiceRecordingOverlay } from "./widget-ui/composer/VoiceRecordingOverlay";
import type { ComposerPhase } from "./widget-ui/composer/types";

export type ComposerVoice = ReturnType<typeof useVoiceRecorder>;
export type ComposerAttachment = { file: File | null; errorText: string; pick: (file: File | null) => void; clear: () => void };

type Props = {
  accent: string;
  input: string;
  placeholder?: string;
  replyQuote?: { author: string; text: string } | null;
  focusRequest?: number;
  onInput: (value: string) => void;
  onSend: () => void;
  onCancelReply?: () => void;
  voice?: ComposerVoice;
  attachment?: ComposerAttachment;
  dictation?: ComposerDictation;
  sending?: boolean;
};
const COMPOSER_MAX_HEIGHT = 132;

function composerPhase(voice?: ComposerVoice, dictation?: ComposerDictation): ComposerPhase {
  if (voice?.state === "recording") return "voice-recording";
  if (voice?.state === "ready" || voice?.state === "sending") return "voice-ready";
  if (dictation?.recording) return "dictating";
  if (dictation?.notice === "recognizing") return "recognizing";
  return "idle";
}

export function ChatComposer({ accent, input, placeholder, replyQuote, focusRequest, onInput, onSend, onCancelReply, voice, attachment, dictation, sending }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasDraft = Boolean(input.trim() || attachment?.file);
  const tooLong = input.trim().length > 4000;
  const phase = composerPhase(voice, dictation);
  const micAvailable = dictation ? dictation.available && dictation.notice !== "unsupported" : voice?.supported;
  const disabled = voice?.state === "sending" || (!hasDraft && voice?.state === "permission")
    || (!hasDraft && dictation?.notice === "permission") || (phase === "idle" && (hasDraft ? sending : !micAvailable));
  const labels = {
    stop: t("speech.stop"), recognizing: t("speech.recognizing"),
    sendVoice: t("chat.send_voice"), sendText: t("chat.send"),
    dictate: t("speech.dictate"), recordVoice: t("chat.record_voice"),
    deleteVoice: t("chat.delete_voice"), deleteTitle: t("chat.delete_voice"),
  };

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = input && node.clientWidth && node.scrollHeight
      ? Math.min(node.scrollHeight, COMPOSER_MAX_HEIGHT) + "px"
      : "";
  }, [input]);

  useEffect(() => {
    if (focusRequest) textareaRef.current?.focus();
  }, [focusRequest]);

  function primaryAction() {
    if (disabled || phase === "recognizing") return;
    if (phase === "dictating") { dictation?.stop(); return; }
    if (phase === "voice-recording") { voice?.stop(); return; }
    if (phase === "voice-ready") { void voice?.send(); return; }
    if (hasDraft) {
      if (voice?.state === "permission") voice.cancel();
      if (dictation?.notice === "permission") dictation.cancel();
      if (!tooLong) onSend();
      return;
    }
    if (dictation) dictation.start();
    else void voice?.start();
  }

  return (
    <div className={classes.composer} style={{ "--cb-accent": accent } as React.CSSProperties}>
      {replyQuote && onCancelReply && <MessageReplyQuote {...replyQuote} onClear={onCancelReply} clearLabel={t("chat.cancel_reply")} />}
      {dictation && <DictationStatus dictation={dictation} tooLong={tooLong} />}
      {(voice?.errorText || voice?.limitNotice) && <div role="status" style={{ marginBottom: 8, fontSize: 12, color: "var(--cb-required, #cf1322)" }}>{voice.errorText || voice.limitNotice}</div>}
      {attachment?.errorText && <div role="alert" style={{ marginBottom: 8, fontSize: 12, color: "var(--cb-required, #cf1322)" }}>{attachment.errorText}</div>}
      {attachment?.file && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, padding: "6px 8px 6px 10px", border: "1px solid var(--cb-attachment-border, #e8e8e8)", borderRadius: 10, background: "var(--cb-attachment-surface, #fafafa)", fontSize: 12.5, color: "var(--cb-label, #434343)" }}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="var(--cb-muted, #8c8c8c)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>{attachment.file.name}</span>
          <span style={{ color: "var(--cb-muted, #8c8c8c)", fontSize: 11.5, flex: "none" }}>{formatBytes(attachment.file.size)}</span>
          <button disabled={sending} onClick={attachment.clear} aria-label={t("chat.remove_file")} style={{ border: "none", background: "transparent", padding: 0, display: "flex", cursor: "pointer", color: "var(--cb-muted, #8c8c8c)", flex: "none" }}><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6M9 9l6 6" /></svg></button>
        </div>
      )}
      <ComposerInputRow
        phase={phase}
        overlay={<VoiceRecordingOverlay phase={phase} seconds={voice?.seconds ?? 0} onDelete={() => voice?.cancel()} disabled={voice?.state === "sending"} labels={labels} />}
        action={<ComposerPrimaryAction phase={phase} mode={dictation ? "dictation" : "voice"} hasDraft={hasDraft} tooLong={tooLong} disabled={disabled} onPrimaryAction={primaryAction} recognizingIndicator={<Loader size={20} />} labels={labels} />}
      >
        {attachment && (
          <>
            <button disabled={sending} className={`wc-icon-button ${classes.composerButton}`} onClick={() => fileInputRef.current?.click()} aria-label={t("chat.attach_file")}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg></button>
            <input ref={fileInputRef} type="file" hidden onChange={(event) => { attachment.pick(event.target.files?.[0] ?? null); event.target.value = ""; }} />
          </>
        )}
        <textarea
          ref={textareaRef}
          rows={1}
          readOnly={sending}
          value={input}
          onChange={(event) => onInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") { if (voice?.state === "permission") voice.cancel(); dictation?.cancel(); onCancelReply?.(); }
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (phase === "idle" && hasDraft) primaryAction();
          }}
          placeholder={placeholder ?? t("chat.message_placeholder")}
          className={classes.composerInput}
        />
      </ComposerInputRow>
    </div>
  );
}
