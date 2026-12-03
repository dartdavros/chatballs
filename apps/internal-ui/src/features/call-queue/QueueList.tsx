import { formatAudioDuration } from "@chatballs/ui";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { initials } from "../conversations/assigneeOptions";
import type { WaitingCall } from "./api";

type Props = { calls: WaitingCall[]; now: number; busy: boolean; take: (call: WaitingCall) => void };

export function QueueList({ calls, now, busy, take }: Props) {
  if (!calls.length) return <p className="cq-message">{t("calls.queue_empty")}</p>;
  return <ul className="cq-list">{calls.map(call => {
    const name = call.contactName || t("conversations.customer");
    const seconds = Math.max(0, Math.floor((now - Date.parse(call.requestedAt)) / 1000));
    const duration = formatAudioDuration(seconds);
    return <li key={call.id}>
      <span className="cq-avatar" aria-hidden="true">{initials(name)}</span>
      <div className="cq-contact"><strong title={name}>{name}</strong>
        <small>{t(call.kind === "VIDEO" ? "sales.video_call" : "conversations.audio_call")} · {t("calls.queue_waiting_time", { duration })}</small>
      </div>
      <Button variant="primary" disabled={busy} onClick={() => take(call)}>{t("calls.queue_take")}</Button>
    </li>;
  })}</ul>;
}
