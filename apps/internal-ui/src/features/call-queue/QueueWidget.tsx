import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import type { WaitingCall } from "./api";
import { useQueueDock } from "./QueueDock";
import { QueuePanel } from "./QueuePanel";
import { useWaitingCalls } from "./useWaitingCalls";
import { useQueueRingtone } from "./useQueueRingtone";
import "./queue-widget.css";

export function QueueWidget({ viewerId, onTake }: { viewerId: number; onTake: (call: WaitingCall) => Promise<void> }) {
  const dock = useQueueDock();
  const queue = useWaitingCalls(onTake);
  const count = queue.loadError ? undefined : queue.items?.length;
  const waiting = count === undefined ? "unknown" : count > 0 ? "yes" : "no";
  const ringtone = useQueueRingtone(`call-queue.${viewerId}`, waiting === "yes");
  const [openedAt, setOpenedAt] = useState<HTMLElement | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpenedAt(null); toggle.current?.focus(); }, []);
  if (!dock) return null;
  const open = dock === openedAt;
  const change = () => open ? close() : setOpenedAt(dock);
  const title = t("settings.call_queue");
  const badge = <b className="cq-count">{count ?? "–"}</b>;
  const soundLabel = t(ringtone.muted ? "calls.queue_unmute" : "calls.queue_mute");
  const sound = <button className="cq-mute" type="button" onClick={ringtone.toggle}
    aria-label={soundLabel} data-tip={soundLabel} aria-pressed={ringtone.muted}>
    <Icon name={ringtone.muted ? "bellOff" : "bell"} />
  </button>;
  return <>
    {createPortal(<div className="call-queue-widget cq-pill" data-waiting={waiting}>
      <button type="button" className="cq-launch" aria-expanded={open} onClick={change}>
        <Icon name="phone" /><strong>{title}</strong>{badge}
      </button>{sound}
      <button type="button" ref={toggle} className="cq-fold" onClick={change} aria-expanded={open}
        aria-label={t(open ? "conversations.collapse" : "profile.expand")}><Icon name="expand" /></button>
    </div>, dock)}
    {open && createPortal(<QueuePanel dock={dock} queue={queue} sound={sound} badge={badge}
      waiting={waiting} close={close} />, document.body)}
  </>;
}
