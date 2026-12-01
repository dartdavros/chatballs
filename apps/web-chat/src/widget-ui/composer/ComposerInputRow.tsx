import type { ReactNode } from "react";
import { isVoiceOverlayActive } from "./VoiceRecordingOverlay";
import type { ComposerPhase } from "./types";

export interface ComposerInputRowProps {
  phase: ComposerPhase;
  /** Existing attachment control, file input, and textarea, with their handlers. */
  children: ReactNode;
  /** <VoiceRecordingOverlay ... />; remains inside the existing input's space. */
  overlay: ReactNode;
  /** The single <ComposerPrimaryAction ... />. */
  action: ReactNode;
}

/** Exact preview wrappers; attachments and textarea keep their original content. */
export function ComposerInputRow({ phase, children, overlay, action }: ComposerInputRowProps) {
  const voiceActive = isVoiceOverlayActive(phase);

  return (
    <div className="cb-composer-action-row" data-voice-active={voiceActive}>
      <div className="cb-composer-input-area" data-input-area>
        <div className="cb-composer-input-content" inert={voiceActive}>
          {children}
        </div>
        {overlay}
      </div>
      {action}
    </div>
  );
}
