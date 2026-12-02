import { PhoneIcon } from "./AudioCallIcons";
import type { AudioCallStatus } from "./audioCallStates";
import { t } from "../i18n";

export function DeviceControl({ label, icon, on, onClick }: { label: string; icon: React.ReactNode; on: boolean; onClick?: () => void }) {
  return (
    <div className="hub-audio-device-control">
      <button className={`hub-audio-device${on ? "" : " off"}`} onClick={onClick} aria-label={label}>{icon}</button>
      <span>{label}</span>
    </div>
  );
}

export function SingleRoundBar({ label, tone, icon, onClick }: { label: string; tone: "decline"; icon: React.ReactNode; onClick?: () => void }) {
  return (
    <div className="hub-audio-round-stack">
      <button className={`hub-audio-round ${tone}`} onClick={onClick} aria-label={label}>{icon}</button>
      <span className="hub-audio-round-label">{label}</span>
    </div>
  );
}

// Бар для терминальных/ошибочных статусов: кнопки 48px, как в дизайне ended.
export function StatusBar({ status, onClose, onCallAgain, onRetry, onEnd }: { status: AudioCallStatus; onClose?: () => void; onCallAgain?: () => void; onRetry?: () => void; onEnd?: () => void }) {
  const bar = status.bar;
  if (bar === "reconnect") {
    return <SingleRoundBar label={t("call.end")} tone="decline" icon={<PhoneIcon rotated />} onClick={onEnd} />;
  }
  if (bar === "close") {
    return (
      <div className="hub-audio-pill-bar">
        <PillButton kind="ghost" onClick={onClose}>{t("call.close")}</PillButton>
      </div>
    );
  }
  if (bar === "retrySingle") {
    return (
      <div className="hub-audio-pill-bar">
        <PillButton kind="solid" onClick={onCallAgain}>{t("call.call_again")}</PillButton>
      </div>
    );
  }
  if (bar === "retryClose") {
    return (
      <div className="hub-audio-pill-bar two">
        <PillButton kind="ghost" onClick={onClose}>{t("call.close")}</PillButton>
        <PillButton kind="solid" onClick={onRetry}>{t("call.retry")}</PillButton>
      </div>
    );
  }
  if (bar === "retryCheck") {
    return (
      <div className="hub-audio-pill-bar two">
        <PillButton kind="ghost" onClick={onClose}>{t("call.close")}</PillButton>
        <PillButton kind="solid" onClick={onRetry}>{t("call.retry_check")}</PillButton>
      </div>
    );
  }
  // ended / connecting
  return (
    <div className="hub-audio-pill-bar two">
      <PillButton kind="ghost" onClick={onClose}>{t("call.close")}</PillButton>
      <PillButton kind="solid" onClick={onCallAgain}>{t("call.call_again")}</PillButton>
    </div>
  );
}

function PillButton({ kind, onClick, children }: { kind: "solid" | "ghost"; onClick?: () => void; children: React.ReactNode }) {
  return <button className={`hub-audio-pill ${kind}`} onClick={onClick}>{children}</button>;
}
