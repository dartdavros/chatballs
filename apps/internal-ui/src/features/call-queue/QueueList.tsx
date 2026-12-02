import { useEffect, useState } from "react";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { initials } from "../conversations/assigneeOptions";
import type { WaitingCall } from "./api";

type Props = { calls: WaitingCall[]; busy: boolean; take: (call: WaitingCall) => void };

export function QueueList({ calls, busy, take }: Props) {
  const [now, setNow] = useState(Date.now);
  const waiting = calls.length > 0;
  useEffect(() => {
    if (!waiting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  if (!waiting) return <p className="cq-message">{t("calls.queue_empty")}</p>;
  return <ul className="cq-list">{calls.map(call => {
    const name = call.contactName || t("conversations.customer");
    const seconds = Math.max(0, Math.floor((now - Date.parse(call.requestedAt)) / 1000));
    const duration = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
    return <li key={call.id}>
      <span className="cq-avatar" aria-hidden="true">{initials(name)}</span>
      <div className="cq-contact"><strong title={name}>{name}</strong>
        <small>{t(call.kind === "VIDEO" ? "sales.video_call" : "conversations.audio_call")} · {duration}</small>
      </div>
      <Button variant="primary" disabled={busy} onClick={() => take(call)}>{t("calls.queue_take")}</Button>
    </li>;
  })}</ul>;
}
