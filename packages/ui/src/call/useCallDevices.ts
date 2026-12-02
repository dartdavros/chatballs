import type { CallRtcClient, CallSide } from "@chatballs/shared";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

function saved(key: string, video: boolean) {
  try {
    const item = JSON.parse(sessionStorage.getItem(key) ?? "null");
    return { mic: item?.mic !== false, cam: video && item?.cam !== false };
  } catch { return { mic: true, cam: video }; }
}

export function useCallDevices(side: CallSide, callId: string, video: boolean,
  local: RefObject<MediaStream | null>, client: RefObject<CallRtcClient | null>) {
  const key = `chatballs-devices:${side}:${callId}`;
  const [state, setState] = useState(() => saved(key, video));
  const preferences = useRef(state);
  const acquiring = useRef(new Set<string>());
  useEffect(() => {
    preferences.current = saved(key, video);
    setState(preferences.current);
  }, [key, video]);

  const sync = useCallback((stream: MediaStream | null) => {
    setState({ mic: !!stream?.getAudioTracks().some(t => t.enabled), cam: !!stream?.getVideoTracks().some(t => t.enabled) });
  }, []);

  async function toggle(kind: "audio" | "video") {
    const stream = local.current;
    const field = kind === "audio" ? "mic" : "cam";
    const enable = !state[field];
    if (acquiring.current.has(kind)) return;
    if (stream && enable && !stream.getTracks().some(track => track.kind === kind)) {
      acquiring.current.add(kind);
      let added: MediaStreamTrack | undefined;
      try {
        const media = await navigator.mediaDevices.getUserMedia({ [kind]: true });
        added = media.getTracks()[0];
        if (!added || local.current !== stream) { added?.stop(); return; }
        if (client.current) await client.current.attachTrack(added);
        else stream.addTrack(added);
        if (local.current !== stream) { added.stop(); return; }
      } catch { added?.stop(); return; }
      finally { acquiring.current.delete(kind); }
    }
    const next = { ...preferences.current, [field]: enable };
    preferences.current = next;
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* Storage is optional. */ }
    if (stream) {
      stream.getTracks().filter(track => track.kind === kind).forEach(track => { track.enabled = enable; });
      const mic = stream.getAudioTracks().some(track => track.enabled);
      const cam = stream.getVideoTracks().some(track => track.enabled);
      client.current?.setMediaState(mic, cam);
      sync(stream);
    } else setState(next);
  }
  return { preferences, sync, micOn: state.mic, camOn: state.cam,
    toggleMic: () => { void toggle("audio"); }, toggleCam: () => { void toggle("video"); } };
}
