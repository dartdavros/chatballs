import { PanelIconButton } from "./PanelIconButton";

export function PaneToggle({ label, onClick, expanded, controls, mirrored = false, className = "" }: {
  label: string;
  onClick: () => void;
  expanded: boolean;
  controls?: string;
  mirrored?: boolean;
  className?: string;
}) {
  return <PanelIconButton icon="collapseLeft" label={label} onClick={onClick}
    aria-expanded={expanded} aria-controls={controls} className={`pane-toggle ${mirrored ? "is-mirrored" : ""} ${className}`} />;
}
