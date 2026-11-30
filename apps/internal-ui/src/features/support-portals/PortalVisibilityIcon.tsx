import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import type { PortalVisibility } from "./visibility";
import "./styles-visibility.css";

const indicator = {
  visible: { icon: "eye", label: "portals.visible_in_portal" },
  hidden: { icon: "eyeOff", label: "portals.hidden_in_portal" },
  "link-only": { icon: "attach", label: "portals.link_only" },
} as const;

export function PortalVisibilityIcon({ visibility }: { visibility: PortalVisibility }) {
  const { icon, label } = indicator[visibility];
  const description = t(label);
  return (
    <span className="portal-visibility-indicator" role="img" aria-label={description}
      data-tip={description} data-visibility={visibility}>
      <Icon name={icon} size={15} />
    </span>
  );
}
