import { useEffect, useState } from "react";
import { useLoopingAudio } from "@chatballs/ui";

export function useQueueRingtone(key: string, waiting: boolean) {
  const storageKey = `chatballs.ui.muted.${key}`;
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(storageKey) === "true"; }
    catch { return false; }
  });
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setMuted(event.newValue === "true");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [storageKey]);
  useLoopingAudio("/audio/ringtone.mp3", waiting && !muted, 0.5);
  function toggle() {
    setMuted(!muted);
    try { localStorage.setItem(storageKey, String(!muted)); } catch { /* Session only. */ }
  }
  return { muted, toggle };
}
