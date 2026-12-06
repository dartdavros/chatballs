import { useState } from "react";
import { authorAvatarUrl, attachmentUrl, MAX_FILE_BYTES, voiceAudioUrl } from "./api";
import { BrandFooter } from "./BrandFooter";
import { CallInviteBanner, ChatBody, ChatComposer, ChatHeader, StartChatFooter } from "./ChatView";
import { usePanelFullscreen } from "./usePanelFullscreen";
import { useChatSession } from "./useChatSession";
import { resolveWidgetAppearance } from "./widgetAppearance";
import { WidgetStyles } from "./WidgetStyles";
import { widgetClasses as classes } from "./widgetClasses";
import { t } from "./i18n";
import { PreChatForm } from "./PreChatForm";
import { WidgetCall } from "./call/WidgetCall";
import { IncomingAvailability } from "./IncomingAvailability";

function closePanel() {
  window.parent.postMessage({ type: "chatballs-chat-close" }, "*");
}

/** Размер окна держит лоадер: панель живёт в iframe и сама себя не растянет. */
function requestExpanded(expanded: boolean) {
  window.parent.postMessage({ type: "chatballs-chat-expand", expanded }, "*");
}

export function App() {
  const {
    playback, config, greeting, state, accepted, siteValues, siteEvent, messages, ratingRequests,
    conversationId, sending, thinking, call, input, setInput, starting, recorder, dictation, bodyRef,
    token, lastContactRequestId, showPhoneForm, unavailable, accept, send, submitContact,
    showCall, declineCallInvite, attachment, attachmentError, setAttachment, setAttachmentError,
    reply, callPanel, closeCall,
    incomingReason, checkingIncoming, chatEnabled,
  } = useChatSession();
  const [expanded, setExpanded] = useState(false);
  const fullscreen = usePanelFullscreen();
  const { accent, theme, headerIcon, customCss } = resolveWidgetAppearance(config);
  const title = config?.title || t("chat.chat");

  const showIncomingState = Boolean(config?.available && (incomingReason || checkingIncoming));
  const available = Boolean(config?.available && !showIncomingState);
  const showPreChat = Boolean(available && config?.preChat?.enabled && !accepted);
  const inChat = available && chatEnabled;
  const invited = call && call.initiatorSide !== "CUSTOMER" && (call.status === "REQUESTED" || call.status === "RINGING");

  function toggleExpanded() {
    setExpanded((previous) => {
      requestExpanded(!previous);
      return !previous;
    });
  }

  function pickAttachment(file: File | null) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setAttachmentError(t("chat.file_too_big"));
      return;
    }
    setAttachmentError("");
    setAttachment(file);
  }

  return (
    <div className={classes.root} data-widget-theme={theme} style={{ "--cb-accent": accent } as React.CSSProperties}>
      <WidgetStyles customCss={customCss} />
      {callPanel ? <WidgetCall sessionToken={token} {...callPanel} onClose={closeCall} /> : <>
        <ChatHeader
          icon={headerIcon} accent={accent} title={title} expanded={expanded} canExpand={!fullscreen}
          onToggleExpand={toggleExpanded} onClose={closePanel} onCall={(kind) => void showCall(kind)}
          callDisabled={!inChat || Boolean(call)} callFeatures={config?.features}
        />
        {showIncomingState ? (
          <IncomingAvailability reason={checkingIncoming ? null : incomingReason} />
        ) : showPreChat && config ? (
          <PreChatForm config={config} accent={accent} title={title} siteValues={siteValues} starting={starting} onAccept={accept} />
        ) : (
          <ChatBody
            greeting={greeting} playback={playback} bodyRef={bodyRef} siteEvent={siteEvent} config={config}
            unavailable={unavailable} accepted={accepted} accent={accent} title={title} messages={messages}
            conversationId={conversationId} onReply={reply.select} ratingRequests={ratingRequests} pending={[]}
            awaiting={thinking && state === "ai"} state={state} lastContactRequestId={lastContactRequestId}
            showPhoneForm={showPhoneForm} onSubmitContact={submitContact}
            authorAvatarUrlFor={token ? (id) => authorAvatarUrl(token, id) : undefined}
            audioUrlFor={token ? (id) => voiceAudioUrl(token, id) : undefined}
            attachmentUrlFor={token ? (id, inline) => attachmentUrl(token, id, inline) : undefined}
          />
        )}
        {inChat && invited && (
          <CallInviteBanner call={call} accent={accent} onAccept={() => void showCall(call.kind, true)} onDecline={() => void declineCallInvite()} />
        )}
        {available && !accepted && !showPreChat && <StartChatFooter accent={accent} starting={starting} onAccept={() => void accept()} />}
        {inChat && (
          <ChatComposer
            accent={accent} input={input} replyQuote={reply.quote} focusRequest={reply.target ? reply.focusRequest : undefined}
            onCancelReply={reply.clear} sending={sending} onInput={setInput} onSend={() => void send()}
            dictation={config?.speech?.microphoneMode === "dictation" ? dictation : undefined}
            voice={config?.features?.voiceMessages === false ? undefined : recorder}
            attachment={{ file: attachment, errorText: attachmentError, pick: pickAttachment, clear: () => setAttachment(null) }}
          />
        )}
        {available && <BrandFooter accent={accent} />}
      </>}
    </div>
  );
}
