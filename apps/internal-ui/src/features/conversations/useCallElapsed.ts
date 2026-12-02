import { useEffect, useState } from "react";

export function useCallElapsed(connectedAt: string | null, active: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!connectedAt || !active) return;
    const update = () => setSeconds(Math.max(0, Math.floor((Date.now() - new Date(connectedAt).getTime()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [active, connectedAt]);
  return seconds;
}
