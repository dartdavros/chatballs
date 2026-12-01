import type { ComposerPrimaryActionProps } from "./types";
import { StopIcon, SendIcon, DictationIcon, VoiceIcon } from "./ComposerIcons";

export type {
  ComposerMode, ComposerPhase, ComposerLabels,
  ComposerPrimaryActionProps, VoiceRecordingOverlayProps
} from "./types";
export { VoiceRecordingOverlay, isVoiceOverlayActive } from "./VoiceRecordingOverlay";

/**
 * The one primary button: microphone → stop → send, or text → send.
 * Keep the existing cb-composer-button / cb-record-button / cb-send-button CSS.
 * This component does not start a recorder, perform transcription, or send data.
 */
export function ComposerPrimaryAction({
  phase,
  mode,
  hasDraft,
  tooLong = false,
  disabled = false,
  onPrimaryAction,
  recognizingIndicator,
  labels
}: ComposerPrimaryActionProps) {
  const recording = phase === "dictating" || phase === "voice-recording";
  const recognizing = phase === "recognizing";
  const ready = phase === "voice-ready";
  const sendText = hasDraft && !recording && !recognizing;
  const label = recording
    ? labels.stop
    : recognizing
      ? labels.recognizing
      : ready
        ? labels.sendVoice
        : sendText
          ? labels.sendText
          : mode === "dictation"
            ? labels.dictate
            : labels.recordVoice;

  return (
    <button
      type="button"
      data-primary-action
      data-stop-active={recording || undefined}
      className={`wc-icon-button cb-composer-button ${ready || sendText ? "cb-send-button" : "cb-record-button"}`}
      onClick={onPrimaryAction}
      disabled={disabled || recognizing || (!recording && !ready && tooLong)}
      aria-label={label}
      style={recording ? { color: "var(--cb-secondary, #595959)", padding: 0 } : undefined}
    >
      {recording
        ? <StopIcon />
        : recognizing
          ? recognizingIndicator
          : ready || sendText
            ? <SendIcon />
            : mode === "dictation"
              ? <DictationIcon />
              : <VoiceIcon />}
    </button>
  );
}
