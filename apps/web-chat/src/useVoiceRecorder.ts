import { useEffect, useRef, useState } from "react";
import { t } from "./i18n";
import { formatBytes } from "./chatFormat";
import { useAudioCapture } from "./speech/useAudioCapture";

export type VoiceRecorderState = "idle" | "permission" | "recording" | "ready" | "sending";

export function useVoiceRecorder({ onSend, maxBytes = 10 * 1024 * 1024 }: {
  onSend: (audio: Blob, durationSeconds: number) => Promise<void>; maxBytes?: number;
}) {
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [limitNotice, setLimitNotice] = useState("");
  const [draft, setDraft] = useState<{ audio: Blob; seconds: number } | null>(null);
  const sendingRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const capture = useAudioCapture({
    maxBytes,
    onError: (kind) => setErrorText(kind === "size" ? t("chat.voice_size_limit", { size: formatBytes(maxBytes) })
      : t(kind === "denied" ? "chat.no_mic_access" : `speech.${kind}`)),
    onComplete: (audio, seconds, limit) => {
      setDraft({ audio, seconds });
      if (limit === "size") setLimitNotice(t("chat.voice_size_limit", { size: formatBytes(maxBytes) }));
    },
  });
  const state: VoiceRecorderState = sending ? "sending" : draft ? "ready" : capture.phase;

  async function send() {
    if (!draft || sendingRef.current) return;
    sendingRef.current = true;
    setErrorText("");
    setSending(true);
    try {
      await onSend(draft.audio, draft.seconds);
      if (mounted.current) {
        setDraft(null);
        setLimitNotice("");
      }
    } catch (error) {
      if (mounted.current) setErrorText(error instanceof Error ? error.message : t("chat.could_not_send_voice"));
    } finally {
      sendingRef.current = false;
      if (mounted.current) setSending(false);
    }
  }
  return {
    supported: typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
    state, seconds: draft?.seconds ?? capture.seconds, errorText, limitNotice,
    start: async () => { if (state === "idle") { setErrorText(""); await capture.start(); } },
    stop: capture.stop,
    send,
    cancel: () => {
      if (sendingRef.current) return;
      capture.cancel();
      setDraft(null);
      setErrorText("");
      setLimitNotice("");
    },
  };
}
