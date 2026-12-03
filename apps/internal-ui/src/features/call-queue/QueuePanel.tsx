import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader, formatAudioDuration } from "@chatballs/ui";
import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import { initials } from "../conversations/assigneeOptions";
import type { ActiveQueueCall } from "./api";
import { QueueList } from "./QueueList";
import { useQueuePanelPosition } from "./QueuePanelPosition";
import type { useWaitingCalls } from "./useWaitingCalls";

function ActiveCallList({ calls, now }: { calls: ActiveQueueCall[]; now: number }) {
  return <>
    <div className="cq-active-heading"><strong>{t("calls.queue_active")}</strong><b className="cq-count">{calls.length}</b></div>
    <ul className="cq-list cq-active">{calls.map(call => {
      const name = call.contactName || t("conversations.customer");
      return <li key={call.id}>
        <span className="cq-avatar" aria-hidden="true">{initials(name)}</span>
        <div className="cq-contact"><strong title={name}>{name}</strong><small>{t("calls.queue_on_line", { name: call.staffName })}</small></div>
        <span className="cq-duration"><Icon name="phone" size={14} />
          <time>{formatAudioDuration(Math.max(0, Math.floor((now - Date.parse(call.connectedAt)) / 1000)))}</time>
        </span>
      </li>;
    })}</ul>
  </>;
}

type Props = { dock: HTMLElement; queue: ReturnType<typeof useWaitingCalls>; sound: ReactNode; badge: ReactNode;
  waiting: string; close: () => void };

export function QueuePanel({ dock, queue, sound, badge, waiting, close }: Props) {
  const { ref, drag } = useQueuePanelPosition(dock, close);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => { toggle.current?.focus(); }, []);
  const [now, setNow] = useState(Date.now);
  const ticking = Boolean(!queue.loadError && (queue.items?.length || queue.activeCalls.length));
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);
  const title = t("settings.call_queue");
  return <section ref={ref} className="call-queue-widget cq-panel" data-waiting={waiting} aria-label={title}
    onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <header {...drag}><Icon name="grip" /><strong>{title}</strong>{badge}{sound}
      <button type="button" ref={toggle} aria-label={t("conversations.collapse")} onClick={close}><Icon name="minus" /></button>
    </header>
    {queue.actionError && <p className="cq-message" role="alert">{queue.actionError}</p>}
    {queue.loadError ? <p className="cq-message" role="status">{queue.loadError}</p>
      : queue.items ? <><QueueList calls={queue.items} now={now} take={queue.take} busy={queue.busy} />
        <ActiveCallList calls={queue.activeCalls} now={now} /></>
      : <div className="cq-message" role="status" aria-label={t("servers.loading")}><Loader size={20} /></div>}
  </section>;
}
