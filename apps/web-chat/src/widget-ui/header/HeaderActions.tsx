import type { ReactNode } from "react";

export interface HeaderActionLabels {
  audioCall: string;
  videoCall: string;
  expand: string;
  shrink: string;
  collapse: string;
}

export interface HeaderActionsProps {
  expanded: boolean;
  /** Preserve the existing responsive condition: hide expand on narrow screens. */
  canExpand?: boolean;
  audioDisabled?: boolean;
  videoDisabled?: boolean;
  onAudioCall: () => void;
  onVideoCall: () => void;
  onToggleExpanded: () => void;
  onCollapse: () => void;
  /** Resolve these strings with the application's t(...) function. */
  labels: HeaderActionLabels;
}

/**
 * Insert after the existing header logo/title; replaces only its action buttons.
 * Callbacks connect to the application's call and window state, without adding
 * a mock call flow. Existing wc-icon-button hover/active behavior is retained.
 */
export function HeaderActions({
  expanded,
  canExpand = true,
  audioDisabled,
  videoDisabled,
  onAudioCall,
  onVideoCall,
  onToggleExpanded,
  onCollapse,
  labels
}: HeaderActionsProps) {
  return (
    <div className="cb-header-actions">
      {(!audioDisabled || !videoDisabled) && <div className="cb-header-action-group">
        {!audioDisabled && <HeaderButton label={labels.audioCall} onClick={onAudioCall}>
          <HeaderIcon>
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.81.36 1.6.7 2.34a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.74-1.27a2 2 0 0 1 2.11-.45c.74.34 1.53.57 2.34.7A2 2 0 0 1 22 16.92z" />
          </HeaderIcon>
        </HeaderButton>}
        {!videoDisabled && <HeaderButton label={labels.videoCall} onClick={onVideoCall}>
          <HeaderIcon>
            <path d="M23 7l-7 5 7 5V7z" />
            <rect x="1" y="5" width="15" height="14" rx="2.5" />
          </HeaderIcon>
        </HeaderButton>}
      </div>}
      <div className="cb-header-action-group">
        {canExpand && (
          <HeaderButton label={expanded ? labels.shrink : labels.expand} onClick={onToggleExpanded}>
            <HeaderIcon>
              {expanded ? (
                <>
                  <path d="M9 3v4a2 2 0 0 1-2 2H3" />
                  <path d="M15 3v4a2 2 0 0 0 2 2h4" />
                  <path d="M9 21v-4a2 2 0 0 0-2-2H3" />
                  <path d="M15 21v-4a2 2 0 0 1 2-2h4" />
                </>
              ) : (
                <>
                  <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                  <path d="M16 3h3a2 2 0 0 1 2 2v3" />
                  <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
                  <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                </>
              )}
            </HeaderIcon>
          </HeaderButton>
        )}
        <HeaderButton label={labels.collapse} onClick={onCollapse}>
          <HeaderIcon>
            <line x1="5" y1="12" x2="19" y2="12" />
          </HeaderIcon>
        </HeaderButton>
      </div>
    </div>
  );
}

function HeaderButton({ label, onClick, children, disabled }: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button type="button" className="wc-icon-button cb-header-button"
      aria-label={label} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function HeaderIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.375" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}
