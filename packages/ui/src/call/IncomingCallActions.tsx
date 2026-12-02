import { t } from "../i18n";
import { PhoneIcon } from "./AudioCallIcons";
import "./audio-call.css";

export function IncomingCallActions({ onDecline, onAccept, joining }: {
  onDecline?: () => void; onAccept?: () => void; joining?: boolean;
}) {
  return <div className="hub-audio-pair">
    <Action label={t("call.decline")} accept={false} onClick={onDecline} />
    <Action label={t("call.accept")} accept onClick={onAccept} disabled={joining} />
  </div>;
}

function Action({ label, accept, onClick, disabled }: {
  label: string; accept: boolean; onClick?: () => void; disabled?: boolean;
}) {
  return <div className="hub-audio-round-stack">
    <button className={`hub-audio-round ${accept ? "accept" : "decline"}`} disabled={disabled}
      onClick={onClick} aria-label={label}><PhoneIcon rotated={!accept} /></button>
    <span className="hub-audio-round-label">{label}</span>
  </div>;
}
