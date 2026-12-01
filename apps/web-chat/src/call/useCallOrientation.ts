import { useEffect, useState } from "react";

const LANDSCAPE = "(orientation: landscape)";

export function useCallOrientation(video: boolean) {
  const [landscape, setLandscape] = useState(() => matchMedia(LANDSCAPE).matches);

  useEffect(() => {
    if (!video) return;
    const media = matchMedia(LANDSCAPE);
    const embedded = window.parent !== window;
    let hostOrientationKnown = false;

    function syncViewport() {
      if (!hostOrientationKnown) setLandscape(media.matches);
    }

    function onHostLayout(event: MessageEvent) {
      if (event.source !== window.parent || event.data?.type !== "chatballs-chat-layout"
        || typeof event.data.landscape !== "boolean") return;
      hostOrientationKnown = true;
      setLandscape(event.data.landscape);
    }

    syncViewport();
    media.addEventListener("change", syncViewport);
    window.addEventListener("resize", syncViewport);
    if (embedded) {
      window.addEventListener("message", onHostLayout);
      window.parent.postMessage({ type: "chatballs-video-layout", active: true }, "*");
    }
    return () => {
      media.removeEventListener("change", syncViewport);
      window.removeEventListener("resize", syncViewport);
      if (embedded) {
        window.removeEventListener("message", onHostLayout);
        window.parent.postMessage({ type: "chatballs-video-layout", active: false }, "*");
      }
    };
  }, [video]);

  return landscape;
}
