import type { ReactNode } from "react";

export type ComposerMode = "dictation" | "voice";
export type ComposerPhase =
  | "idle"
  | "dictating"
  | "recognizing"
  | "voice-recording"
  | "voice-ready";

export interface ComposerLabels {
  stop: string;
  recognizing: string;
  sendVoice: string;
  sendText: string;
  dictate: string;
  recordVoice: string;
  deleteVoice: string;
  deleteTitle: string;
}

export interface ComposerPrimaryActionProps {
  phase: ComposerPhase;
  mode: ComposerMode;
  /** True for non-whitespace text OR an attached file, as in the existing composer. */
  hasDraft: boolean;
  tooLong?: boolean;
  disabled?: boolean;
  /** Delegate to the existing composer/recorder state machine. */
  onPrimaryAction: () => void;
  /** Pass the project's existing Loader at size 20 to preserve its exact animation. */
  recognizingIndicator: ReactNode;
  /** Resolve these strings with the application's t(...) function. */
  labels: ComposerLabels;
}

export interface VoiceRecordingOverlayProps {
  phase: ComposerPhase;
  seconds: number;
  /** Optional waveform bar heights in CSS pixels. Defaults to the preview's 32 bars. */
  waveform?: readonly number[];
  /** Cancel/reset the existing recorder or discard its unsent audio. */
  onDelete: () => void;
  disabled?: boolean;
  /** Resolve these strings with the application's t(...) function. */
  labels: ComposerLabels;
}
