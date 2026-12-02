import { useEffect, useRef, useState } from "react";
import { Loader } from "@chatballs/ui";
import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import { useDraggablePosition } from "../../shared/useDraggablePosition";
import { QueueList } from "./QueueList";
import { useWaitingCalls } from "./useWaitingCalls";
import { useQueueRingtone } from "./useQueueRingtone";
import type { WaitingCall } from "./api";
import "./queue-widget.css";

type Mode = "bar" | "mini" | "open";

function storedMode(key: string): Mode {
  try {
    const value = localStorage.getItem(key);
    return value === "mini" || value === "open" ? value : "bar";
  } catch { return "bar"; }
}

export function QueueWidget({ viewerId, onTake }: { viewerId: number; onTake: (call: WaitingCall) => Promise<void> }) {
  const key = `call-queue.${viewerId}`;
  const modeKey = `chatballs.ui.mode.${key}`;
  const [mode, setMode] = useState<Mode>(() => storedMode(modeKey));
  const queue = useWaitingCalls(onTake);
  const drag = useDraggablePosition<HTMLDivElement>(key, { right: 24, bottom: 24 });
  const toggle = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const count = queue.loadError ? undefined : queue.items?.length;
  const title = t("settings.call_queue");
  const ringtone = useQueueRingtone(key, (count ?? 0) > 0);

  function change(next: Mode) {
    returnFocus.current = true;
    setMode(next);
    try { localStorage.setItem(modeKey, next); } catch { /* Storage is optional. */ }
  }
  useEffect(() => {
    if (returnFocus.current) toggle.current?.focus();
    returnFocus.current = false;
  }, [mode]);
  useEffect(() => {
    if (!queue.ring || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = drag.ref.current?.firstElementChild?.animate([
      { transform: "rotate(0)" }, { transform: "rotate(-4deg)" }, { transform: "rotate(4deg)" },
      { transform: "rotate(-4deg)" }, { transform: "rotate(4deg)" }, { transform: "rotate(0)" },
    ], { duration: 480, iterations: 2, easing: "ease-in-out" });
    return () => animation?.cancel();
  }, [queue.ring, drag.ref]);

  const badge = <b className="cq-count">{count ?? "–"}</b>;
  const sound = <button type="button" className="cq-mute" onClick={ringtone.toggle}
    aria-pressed={ringtone.muted} aria-label={t("calls.queue_mute")}
    data-tip={t(ringtone.muted ? "calls.queue_unmute" : "calls.queue_mute")}>
    <Icon name={ringtone.muted ? "bellOff" : "bell"} />
  </button>;
  return <div ref={drag.ref} style={drag.style} className="call-queue-widget" data-mode={mode}
    data-waiting={count === undefined ? "unknown" : count > 0 ? "yes" : "no"}>
    {mode === "open" ? <section className="cq-panel" aria-label={title}
      onKeyDown={event => { if (event.key === "Escape") change("bar"); }}>
      <header onPointerDown={event => { if (!(event.target as Element).closest("button")) drag.onPointerDown(event); }}>
        <Icon name="grip" /><strong>{title}</strong>{badge}
        {sound}
        <button type="button" ref={toggle} aria-label={t("conversations.collapse")} onClick={() => change("bar")}>
          <Icon name="minus" />
        </button>
      </header>
      {queue.actionError && <p className="cq-message" role="alert">{queue.actionError}</p>}
      {queue.loadError ? <p className="cq-message" role="status">{queue.loadError}</p>
        : queue.items ? <QueueList calls={queue.items} take={queue.take} busy={queue.busy} />
          : <div className="cq-message" role="status" aria-label={t("servers.loading")}><Loader size={20} /></div>}
    </section> : <div className="cq-pill">
      <button ref={toggle} type="button" className="cq-launch" aria-label={`${title} · ${count ?? "–"}`}
        onPointerDown={drag.onPointerDown} onClick={event => { if (!event.detail || !drag.wasDragged()) change("open"); }}>
        <Icon name="phone" />{mode === "bar" && <strong>{title}</strong>}{badge}
      </button>
      {mode === "bar" && sound}
      {mode === "bar" && <button className="cq-fold" type="button" aria-label={t("calls.queue_compact")}
        onClick={() => change("mini")}><Icon name="chevronsRight" /></button>}
    </div>}
  </div>;
}
