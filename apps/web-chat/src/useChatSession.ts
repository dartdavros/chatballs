import { useEffect, useRef, useState } from "react";

import {
  declineWebchatCall,
  getConfig,
  openWebchatCall,
  requestWebchatCall,
  poll,
  sendContact,
  sendMessage,
  sendFile,
  sendVoice,
  type CallInfo,
  type CallBootstrap,
  type CallKind,
  type Poll,
  type WebConfig,
  type WebMessage,
} from "./api";
import { useScrollToLatest } from "./useScrollToLatest";
import { useWidgetConsent } from "./useWidgetConsent";
import { useChatPolling } from "./useChatPolling";
import { useVoiceRecorder } from "./useVoiceRecorder";
import { useDictation } from "./speech/useDictation";
import { useAnswerPlayback } from "./speech/useAnswerPlayback";
import { appendDictation } from "./speech/draft";
import { useWidgetActivity } from "./widgetActivity";
import { useVisitorSignals } from "./useVisitorSignals";
import { applyWidgetLanguage, t } from "./i18n";
import type { RatingRequest } from "./ratings/api";
import { useSiteEvents } from "./proactivity/useSiteEvents";
import { useMessageReply } from "./useMessageReply";

const PARAMS = new URLSearchParams(location.search);
const WIDGET_KEY = PARAMS.get("widgetKey") || "";
const LEGACY_CHANNEL = PARAMS.get("channel") || "";
const DEMO_DIALOG = PARAMS.get("demoDialog");
const DEMO_ENTRY = DEMO_DIALOG ? new URLSearchParams(location.hash.slice(1)).get("entry") ?? "" : undefined;
const ENTRY = WIDGET_KEY ? { widgetKey: WIDGET_KEY, demoEntry: DEMO_ENTRY } : { channel: LEGACY_CHANNEL };
const HOST_ORIGIN = document.referrer ? new URL(document.referrer).origin : location.origin;
const TOKEN_KEY = `chatballs-chat-token:${WIDGET_KEY || `channel:${LEGACY_CHANNEL}`}${DEMO_DIALOG ? `:${DEMO_DIALOG}` : ""}`;

export function useChatSession() {
  const [config, setConfig] = useState<WebConfig | null>(null);
  function reloadConfig() {
    return getConfig(ENTRY, HOST_ORIGIN).then(loaded => { applyWidgetLanguage(loaded.language); setConfig(loaded); });
  }
  const refreshConfig = () => { void reloadConfig().catch(() => undefined); };
  const { token, accepted, consentReady, starting, accept, forgetConsent, invalidateConsent, siteValues } = useWidgetConsent(config, ENTRY, HOST_ORIGIN, TOKEN_KEY, refreshConfig);
  const siteEvent = useSiteEvents({ config, token, accepted, consentReady, widgetKey: WIDGET_KEY, hostOrigin: HOST_ORIGIN });
  useVisitorSignals(accepted ? token : null, HOST_ORIGIN);
  const [messages, setMessages] = useState<WebMessage[]>([]);
  const [greeting, setGreeting] = useState<string>();
  const [ratingRequests, setRatingRequests] = useState<RatingRequest[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const [state, setState] = useState<"ai" | "operator" | "waiting">("ai");
  const [awaiting, setAwaiting] = useState(false);
  // Ответ считается на сервере и приедет следующим опросом: до тех пор в ленте
  // висит «печатает».
  const [thinking, setThinking] = useState(false);
  const [input, setInput] = useState("");
  const reply = useMessageReply();
  const sendingDraft = useRef(false);
  const draftAttempt = useRef<{ text: string; file: File | null; replyTo?: number; id: string } | null>(null);
  const voiceAttempt = useRef<{ audio: Blob; replyTo?: number; id: string } | null>(null);
  const [contactSent, setContactSent] = useState(false);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState("");
  const [call, setCall] = useState<CallInfo | null>(null);
  const [callPanel, setCallPanel] = useState<{ kind: CallKind; bootstrap?: CallBootstrap; error?: string; resume?: boolean } | null>(null);
  const callOpening = useRef(false);
  const lastId = useRef(0);
  const openedCallId = useRef("");
  const pollingReady = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollToLatest = useScrollToLatest(bodyRef);
  const incomingCall = Boolean(call && call.initiatorSide !== "CUSTOMER" && (call.status === "REQUESTED" || call.status === "RINGING"));
  const notifyNewMessage = useWidgetActivity(incomingCall);
  const playback = useAnswerPlayback(accepted ? token : null, config?.speech?.playbackAvailable ? config.speech.ttsRevision ?? "" : "", HOST_ORIGIN);
  const dictation = useDictation({
    token: accepted ? token : null, hostOrigin: HOST_ORIGIN, settings: config?.speech,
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
      const ok = await sendVoice(token, audio, durationSeconds, HOST_ORIGIN, attempt.replyTo, attempt.id)
        .catch(() => false);
      if (!ok) throw new Error(t("chat.could_not_send_voice"));
      voiceAttempt.current = null;
      reply.complete(reply.target);
      try { ingestPoll(await poll(token, lastId.current)); } catch { /* polling loop will retry */ }
    },
  });

  useEffect(() => {
    void reloadConfig().catch(() => setConfig({ available: false }));
  }, []);

  function ingestPoll(data: Poll, notify = true) {
    if (data.playback?.consentCurrent === false) {
      playback.clear();
      dictation.cancel();
      invalidateConsent();
      refreshConfig();
    }
    siteEvent.updateStatus(data.siteEvent);
    setRatingRequests(data.ratingRequests || []);
    // Диалог удалили на стороне поддержки — переписка обнуляется, и виджет
    // продолжает жить как только что открытый.
    if (data.reset) {
      dictation.cancel();
      reply.clear();
      draftAttempt.current = null;
      voiceAttempt.current = null;
      playback.clear();
      lastId.current = 0;
      setMessages([]);
      setPending([]);
      setAwaiting(false);
      setContactSent(false);
    }
    setState(data.state);
    setGreeting(data.greeting ?? "");
    if (data.playback) setConfig(previous => previous && previous.speech
      && (previous.speech.ttsRevision !== data.playback!.ttsRevision || previous.speech.playbackAvailable !== data.playback!.playbackAvailable)
      ? { ...previous, speech: { ...previous.speech, ...data.playback } } : previous);
    if (data.autonomous !== undefined) setConfig((previous) => previous && previous.autonomous !== data.autonomous
      ? { ...previous, autonomous: data.autonomous } : previous);
    const callFeatures = data.callFeatures;
    if (callFeatures) {
      setConfig((previous) => {
        if (!previous?.features || (previous.features.audioCalls === callFeatures.audioCalls
          && previous.features.videoCalls === callFeatures.videoCalls)) return previous;
        return { ...previous, features: { ...previous.features, ...callFeatures } };
      });
    }
    setThinking(Boolean(data.thinking));
    setCall(data.call?.callId === openedCallId.current ? null : (data.call ?? null));
    if (!data.messages.length) return;
    if (notify && data.messages.some((message) => message.author === "ai" || message.author === "operator")) notifyNewMessage();
    lastId.current = Math.max(lastId.current, ...data.messages.map((message) => message.id));
    setMessages((previous) => [...previous, ...data.messages.filter((message) => !previous.some((existing) => existing.id === message.id))]);
    if (data.messages.some((message) => message.author !== "client")) setAwaiting(false);
    setPending([]);
  }

  useChatPolling(accepted ? token : null, lastId, pollingReady, ingestPoll, forgetSession);

  useEffect(() => {
    if (!call || callPanel || openedCallId.current === call.callId) return;
    const mayResume = ["ACCEPTED", "CONNECTING", "ACTIVE"].includes(call.status);
    if (mayResume || (call.initiatorSide === "CUSTOMER" && ["REQUESTED", "RINGING"].includes(call.status))) {
      void showCall(call.kind, true, true);
    }
  }, [accepted, token, call, callPanel]);

  useEffect(() => {
    scrollToLatest();
  }, [scrollToLatest, messages, pending, awaiting]);

  function forgetSession() {
    playback.clear();
    reply.clear();
    draftAttempt.current = null;
    voiceAttempt.current = null;
    setGreeting(undefined);
    setRatingRequests([]);
    forgetConsent();
    lastId.current = 0;
    pollingReady.current = false;
    setMessages([]);
    setPending([]);
    setAwaiting(false);
    setThinking(false);
    setCall(null);
    setCallPanel(null);
    setContactSent(false);
  }

  async function send() {
    const text = input.trim();
    if ((!text && !attachment) || !token || !accepted || sendingDraft.current || dictation.busy || text.length > 4000) return;
    sendingDraft.current = true;
    siteEvent.cancel();
    setInput("");
    const file = attachment;
    setAttachment(null);
    setAttachmentError("");
    setPending((previous) => [...previous, file ? `${file.name}${text ? ` · ${text}` : ""}` : text]);
    setAwaiting(true);
    const previous = draftAttempt.current;
    const attempt = previous?.text === text && previous.file === file && previous.replyTo === reply.id
      ? previous : { text, file, replyTo: reply.id, id: crypto.randomUUID() };
    draftAttempt.current = attempt;
    const ok = await (file ? sendFile(token, file, text, attempt.replyTo, attempt.id)
      : sendMessage(token, text, attempt.replyTo, attempt.id)).catch(() => false);
    if (ok) {
      draftAttempt.current = null;
      reply.complete(reply.target);
    } else {
      setInput((current) => current ? appendDictation(text, current) : text);
      if (file) {
        setAttachment((current) => current ?? file);
        setAttachmentError(t("chat.could_not_send_file"));
      }
    }
    try { ingestPoll(await poll(token, lastId.current)); } catch { /* polling loop will retry */ }
    setPending([]);
    setAwaiting(false);
    sendingDraft.current = false;
  }

  async function submitContact(phone: string): Promise<boolean> {
    if (!token) return false;
    const ok = await sendContact(token, phone).catch(() => false);
    if (ok) {
      setContactSent(true);
      try { ingestPoll(await poll(token, lastId.current)); } catch { /* polling loop will retry */ }
    }
    return ok;
  }

  async function showCall(kind: CallKind, incoming = false, restore = false) {
    if (!token || !accepted || callOpening.current || callPanel) return;
    if (!incoming && config?.features?.[kind === "AUDIO" ? "audioCalls" : "videoCalls"] === false) return;
    callOpening.current = true;
    if (recorder.state === "recording") recorder.stop();
    if (recorder.state === "permission") recorder.cancel();
    dictation.cancel();
    playback.stop();
    if (!restore) setCallPanel({ kind });
    try {
      const bootstrap = incoming ? await openWebchatCall(token) : await requestWebchatCall(token, kind, HOST_ORIGIN);
      if (!bootstrap) throw new Error(t("call.invite_stale"));
      openedCallId.current = bootstrap.call.callId;
      setCall(null);
      setCallPanel({ kind, bootstrap, resume: restore && ["ACCEPTED", "CONNECTING", "ACTIVE"].includes(bootstrap.call.status) });
    } catch (error) {
      if (!restore) setCallPanel({ kind, error: error instanceof Error ? error.message : t("call.could_not_connect") });
    } finally {
      callOpening.current = false;
    }
  }

  async function declineCallInvite() {
    if (!token) return;
    await declineWebchatCall(token).catch(() => undefined);
    setCall(null);
  }

  const lastContactRequestId = messages.reduce((current, message) => message.kind === "contact_request" ? message.id : current, 0);
  const showPhoneForm = lastContactRequestId > 0 && !(contactSent || messages.some((message) => message.kind === "contact"));
  const unavailable = config !== null && !config.available;

  return { playback, config, greeting, state, accepted, siteValues, siteEvent, messages, ratingRequests, pending, awaiting, thinking, call, input, setInput, starting, recorder, dictation, bodyRef, token, lastContactRequestId, showPhoneForm, unavailable, accept, send, submitContact, showCall, declineCallInvite, attachment, attachmentError, setAttachment, setAttachmentError, reply, callPanel, closeCall: () => { if (!callOpening.current) setCallPanel(null); } };
}
