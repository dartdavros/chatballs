import { useRef, useState } from "react";
import { sendFile, sendMessage, sendVoice, WidgetSendError, type WebConfig } from "./api";
import { t } from "./i18n";
import { useMessageReply } from "./useMessageReply";
import { useVoiceRecorder } from "./useVoiceRecorder";
import { useDictation } from "./speech/useDictation";
import { appendDictation } from "./speech/draft";

function sendError(error: unknown, fallback: string) {
  return error instanceof WidgetSendError && error.message || fallback;
}

export function useWidgetDraft(token: string | null, accepted: boolean, config: WebConfig | null,
  hostOrigin: string, cancelSiteEvent: () => void, refresh: () => Promise<void>) {
  const [input, setInput] = useState("");
  const reply = useMessageReply();
  const [sending, setSending] = useState(false);
  const sendingDraft = useRef(false);
  const draftAttempt = useRef<{ text: string; file: File | null; replyTo?: number; id: string } | null>(null);
  const voiceAttempt = useRef<{ audio: Blob; replyTo?: number; id: string } | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState("");
  const dictation = useDictation({
    token: accepted ? token : null, hostOrigin, settings: config?.speech,
    onResult: (text) => setInput((current) => appendDictation(current, text)),
  });
  const recorder = useVoiceRecorder({
    maxBytes: config?.speech?.maxRecordingBytes,
    onSend: async (audio, durationSeconds) => {
      if (!token || !accepted) throw new Error(t("chat.could_not_send_voice"));
      const previous = voiceAttempt.current;
      const attempt = previous?.audio === audio && previous.replyTo === reply.id
        ? previous : { audio, replyTo: reply.id, id: crypto.randomUUID() };
      voiceAttempt.current = attempt;
      try {
        await sendVoice(token, audio, durationSeconds, hostOrigin, attempt.replyTo, attempt.id);
      } catch (error) {
        if (error instanceof WidgetSendError) {
          if (error.invalidReply) reply.complete(reply.target);
          void refresh();
        }
        throw new Error(sendError(error, t("chat.could_not_send_voice")));
      }
      voiceAttempt.current = null;
      reply.complete(reply.target);
      await refresh();
    },
  });

  async function send() {
    const text = input.trim();
    if ((!text && !attachment) || !token || !accepted || sendingDraft.current || (dictation.busy && dictation.notice !== "permission") || text.length > 4000) return;
    sendingDraft.current = true;
    setSending(true);
    cancelSiteEvent();
    setAttachmentError("");
    const previous = draftAttempt.current;
    const attempt = previous?.text === text && previous.file === attachment && previous.replyTo === reply.id
      ? previous : { text, file: attachment, replyTo: reply.id, id: crypto.randomUUID() };
    draftAttempt.current = attempt;
    try {
      if (attachment) await sendFile(token, attachment, text, attempt.replyTo, attempt.id);
      else await sendMessage(token, text, attempt.replyTo, attempt.id);
      if (draftAttempt.current !== attempt) return;
      setInput("");
      setAttachment(null);
      draftAttempt.current = null;
      reply.complete(reply.target);
      await refresh();
    } catch (error) {
      if (draftAttempt.current !== attempt) return;
      if (error instanceof WidgetSendError) {
        if (error.invalidReply) reply.complete(reply.target);
        void refresh();
      }
      setAttachmentError(sendError(error, t(attachment ? "chat.could_not_send_file" : "chat.could_not_send_message")));
    } finally {
      setSending(false);
      sendingDraft.current = false;
    }
  }

  function clear() {
    reply.clear();
    setInput("");
    setAttachment(null);
    setAttachmentError("");
    draftAttempt.current = null;
    voiceAttempt.current = null;
    recorder.cancel();
    dictation.cancel();
  }

  return { input, setInput, sending, send, attachment, setAttachment, attachmentError, setAttachmentError,
    reply, recorder, dictation, clear };
}
