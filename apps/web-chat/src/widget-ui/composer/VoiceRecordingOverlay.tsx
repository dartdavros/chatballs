import type { CSSProperties } from "react";
import type { ComposerPhase, VoiceRecordingOverlayProps } from "./types";
import { DeleteIcon } from "./ComposerIcons";

export function isVoiceOverlayActive(phase: ComposerPhase): boolean {
  return phase === "voice-recording" || phase === "voice-ready";
}

// Deterministic preview fallback, matching the existing waveform generator.
const previewWaveform: readonly number[] = (() => {
  const bars: number[] = [];
  let seed = 100;
  for (let index = 0; index < 32; index += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    bars.push(4 + seed % 17);
  }
  return bars;
})();

// The intersection also compiles with older React/csstype declarations.
const timerInkStyle: CSSProperties & {
  textBoxTrim: "trim-both";
  textBoxEdge: "cap alphabetic";
} = { textBoxTrim: "trim-both", textBoxEdge: "cap alphabetic" };

/**
 * Mount INSIDE .cb-composer-input-area beside .cb-composer-input-content.
 * Put data-voice-active={isVoiceOverlayActive(phase)} on .cb-composer-action-row
 * and inert={isVoiceOverlayActive(phase)} on .cb-composer-input-content.
 * The latter contains the existing attachment button and textarea; hiding it
 * preserves the input's geometry. Dictation uses the normal textarea and
 * deliberately renders no timer, waveform, delete button, or status panel.
 */
export function VoiceRecordingOverlay({
  phase,
  seconds,
  waveform = previewWaveform,
  onDelete,
  disabled,
  labels
}: VoiceRecordingOverlayProps) {
  if (!isVoiceOverlayActive(phase)) return null;

  const recording = phase === "voice-recording";
  const wholeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const time = `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;

  return (
    <div
      data-voice-overlay
      style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", gap: 10 }}
    >
      {recording && (
        <span
          data-record-indicator
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: "var(--cb-recording, #f5222d)",
            flex: "none",
            animation: "cbVoiceRecordingPulse 1.2s infinite ease-in-out"
          }}
        />
      )}
      <span
        data-record-time
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12.5,
          lineHeight: 1,
          fontWeight: 600,
          color: recording ? "var(--cb-recording, #f5222d)" : "var(--cb-secondary, #595959)",
          fontVariantNumeric: "tabular-nums",
          flex: "none"
        }}
      >
        <span className="cb-voice-timer-ink" style={timerInkStyle}>{time}</span>
      </span>
      <span
        aria-hidden="true"
        data-record-wave
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          gap: 2,
          height: 24,
          overflow: "hidden"
        }}
      >
        {waveform.map((height, index) => (
          <i
            key={index}
            style={{
              display: "block",
              width: 3,
              height,
              flex: "none",
              borderRadius: 1.5,
              background: "var(--cb-field-border, #d9d9d9)"
            }}
          />
        ))}
      </span>
      <button
        type="button"
        className="cb-voice-delete"
        data-voice-delete
        aria-label={labels.deleteVoice}
        title={labels.deleteTitle}
        onClick={onDelete}
        disabled={disabled}
      >
        <DeleteIcon />
      </button>
    </div>
  );
}
