import { useWidgetDraft } from "./useWidgetDraft";
import { useWidgetCall } from "./call/useWidgetCall";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  getConfig,
  poll,
  sendContact,
  type IncomingUnavailableReason,
  type Poll,
  type WebConfig,
  type WebMessage,
} from "./api";
import { useScrollToLatest } from "./useScrollToLatest";
import { useWidgetConsent } from "./useWidgetConsent";
import { useChatPolling } from "./useChatPolling";
import { useAnswerPlayback } from "./speech/useAnswerPlayback";
import { useWidgetActivity } from "./widgetActivity";
import { useVisitorSignals } from "./useVisitorSignals";
import { applyWidgetLanguage } from "./i18n";
import type { RatingRequest } from "./ratings/api";
import { useSiteEvents } from "./proactivity/useSiteEvents";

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
  const reloadConfig = useCallback(() => {
    return getConfig(ENTRY, HOST_ORIGIN).then(loaded => { applyWidgetLanguage(loaded.language); setConfig(loaded); });
  }, []);
  const refreshConfig = () => { void reloadConfig().catch(() => undefined); };
  const { token, accepted, consentReady, starting, accept, forgetConsent, invalidateConsent, siteValues } = useWidgetConsent(config, ENTRY, HOST_ORIGIN, TOKEN_KEY, refreshConfig);
  const [incoming, setIncoming] = useState<{ token: string; reason: IncomingUnavailableReason | null } | null>(null);
  const configReason = config?.incomingUnavailableReason ?? null;
  const incomingForSession = token && incoming?.token === token ? incoming : null;
  // The public configuration describes new visitors. Only the session can say
  // whether a returning visitor still has an accepted conversation.
  const incomingReason = token ? (accepted ? incomingForSession?.reason ?? null : null) : configReason;
  const checkingIncoming = Boolean(configReason && token && (!consentReady || (accepted && !incomingForSession)));
  const incomingBlocked = checkingIncoming || incomingReason !== null;
  const chatEnabled = accepted && !incomingBlocked;
  const siteEvent = useSiteEvents({ config: incomingBlocked ? null : config, token, accepted: chatEnabled,
    consentReady: consentReady && !incomingBlocked, widgetKey: WIDGET_KEY, hostOrigin: HOST_ORIGIN });
  useVisitorSignals(accepted ? token : null, HOST_ORIGIN);
  const [conversationId, setConversationId] = useState<number | null>();
  const [messages, setMessages] = useState<WebMessage[]>([]);
  const [greeting, setGreeting] = useState<string>();
  const [ratingRequests, setRatingRequests] = useState<RatingRequest[]>([]);
  const [state, setState] = useState<"ai" | "operator" | "waiting">("ai");
  // Ответ считается на сервере и приедет следующим опросом: до тех пор в ленте
  // висит «печатает».
  const [thinking, setThinking] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const lastId = useRef(0);
  const pollingReady = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollToLatest = useScrollToLatest(bodyRef);
  const playback = useAnswerPlayback(accepted ? token : null, config?.speech?.playbackAvailable ? config.speech.ttsRevision ?? "" : "", HOST_ORIGIN);
  const draft = useWidgetDraft(token, chatEnabled, config, HOST_ORIGIN, siteEvent.cancel, async () => {
    if (token) try { ingestPoll(await poll(token, lastId.current)); } catch { /* Polling retries. */ }
  });
  const { recorder, dictation } = draft;
  const calls = useWidgetCall(token, chatEnabled, config?.features, HOST_ORIGIN, () => {
    if (recorder.state === "recording") recorder.stop();
    if (recorder.state === "permission") recorder.cancel();
    dictation.cancel();
    playback.stop();
  });
  const { call } = calls;
  const incomingCall = Boolean(call && call.initiatorSide !== "CUSTOMER" && (call.status === "REQUESTED" || call.status === "RINGING"));
  const notifyNewMessage = useWidgetActivity(incomingCall);

  useEffect(() => {
    void reloadConfig().catch(() => setConfig({ available: false }));
  }, [reloadConfig]);

  useEffect(() => {
    if (token || !configReason) return;
    const timer = setInterval(() => { void reloadConfig().catch(() => undefined); }, 15000);
    return () => clearInterval(timer);
  }, [configReason, token, reloadConfig]);

  function ingestPoll(data: Poll, notify = true) {
    if (token) setIncoming({ token, reason: data.incomingUnavailableReason ?? null });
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
      draft.clear();
      playback.clear();
      lastId.current = 0;
      setMessages([]);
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
    calls.observeCall(data.call);
    if (data.conversationId !== undefined) setConversationId(data.conversationId);
    if (!data.messages.length) return;
    if (notify && data.messages.some((message) => message.author === "ai" || message.author === "operator")) notifyNewMessage();
    lastId.current = Math.max(lastId.current, ...data.messages.map((message) => message.id));
    setMessages((previous) => [...previous, ...data.messages.filter((message) => !previous.some((existing) => existing.id === message.id)).map(message => ({ ...message, conversationId: data.conversationId }))]);
  }

  useEffect(() => {
    if (draft.reply.id && messages.some(message => message.id === draft.reply.id && message.conversationId !== conversationId)) {
      draft.reply.clear();
    }
  }, [conversationId, draft.reply.id, messages]);

  useChatPolling(accepted ? token : null, lastId, pollingReady, ingestPoll, forgetSession);

  useEffect(() => {
    scrollToLatest();
  }, [scrollToLatest, messages]);

  function forgetSession() {
    playback.clear();
    draft.clear();
    setGreeting(undefined);
    setRatingRequests([]);
    forgetConsent();
    lastId.current = 0;
    pollingReady.current = false;
    setMessages([]);
    setThinking(false);
    setIncoming(null);
    calls.reset();
    setContactSent(false);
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

  const lastContactRequestId = messages.reduce((current, message) => message.kind === "contact_request" ? message.id : current, 0);
  const showPhoneForm = lastContactRequestId > 0 && !(contactSent || messages.some((message) => message.kind === "contact"));
  const unavailable = config !== null && !config.available;

  return { ...draft, ...calls, conversationId, playback, config, greeting, state, accepted, siteValues, siteEvent, messages,
    ratingRequests, thinking, bodyRef, token, lastContactRequestId, showPhoneForm, unavailable, starting, accept, submitContact,
    incomingReason, checkingIncoming, chatEnabled };
}
