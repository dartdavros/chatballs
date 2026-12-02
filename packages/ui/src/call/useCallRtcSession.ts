import { useCallDevices } from "./useCallDevices";
import { CallRtcClient, type CallSide, type PublicCallState, type RtcConnectionPhase } from "@chatballs/shared";
import { useCallback, useEffect, useRef, useState } from "react";

import { isTerminalCallStatus } from "./audioCallStates";
import { trackCallConnection } from "./callConnectionPhase";

export type CallMediaIssue = "none" | "video" | "devices" | "unsupported";

type Options = {
  resetKey: string;
  previewEnabled: boolean;
  accessToken: string;
  side: CallSide;
  iceServers: RTCIceServer[];
  videoEnabled?: boolean;
  onCallState: (call: PublicCallState) => void;
};

export function useCallRtcSession(options: Options) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteMicOn, setRemoteMicOn] = useState(true);
  const [remoteCamOn, setRemoteCamOn] = useState(true);
  const [mediaIssue, setMediaIssue] = useState<CallMediaIssue>("none");
  const [connectionPhase, setConnectionPhase] = useState<RtcConnectionPhase | "idle">("idle");
  const [preparing, setPreparing] = useState(false);
  const localRef = useRef<MediaStream | null>(null);
  const clientRef = useRef<CallRtcClient | null>(null);
  const preparePromiseRef = useRef<Promise<MediaStream | null> | null>(null);
  const startPromiseRef = useRef<Promise<boolean> | null>(null);
  const generationRef = useRef(0);
  const videoEnabledRef = useRef(options.videoEnabled ?? true);
  videoEnabledRef.current = options.videoEnabled ?? true;
  const devices = useCallDevices(options.side, options.resetKey, options.videoEnabled !== false, localRef, clientRef);
  const { sync, preferences } = devices;
  const onCallStateRef = useRef(options.onCallState);
  onCallStateRef.current = options.onCallState;

  const stop = useCallback(() => {
    generationRef.current += 1;
    clientRef.current?.dispose();
    clientRef.current = null;
    localRef.current?.getTracks().forEach((track) => track.stop());
    localRef.current = null;
    preparePromiseRef.current = null;
    startPromiseRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setPreparing(false);
  }, []);

  const prepare = useCallback((): Promise<MediaStream | null> => {
    if (localRef.current) return Promise.resolve(localRef.current);
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      setMediaIssue("unsupported");
      return Promise.resolve(null);
    }
    if (preparePromiseRef.current) return preparePromiseRef.current;

    const generation = generationRef.current;
    const pending = (async () => {
      setPreparing(true);
      try {
        // Аудиозвонок запрашивает только микрофон. Видеозвонок сначала запрашивает
        // camera+microphone и честно откатывается в audio-only при проблеме камеры.
        const { mic, cam } = preferences.current;
        const video = videoEnabledRef.current && cam;
        let stream: MediaStream;
        let issue: CallMediaIssue = "none";
        try {
          stream = mic || video ? await navigator.mediaDevices.getUserMedia({ audio: mic, video }) : new MediaStream();
        } catch {
          if (!video || !mic) throw new Error("Media devices unavailable");
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          issue = "video";
        }
        if (generation !== generationRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return null;
        }
        localRef.current = stream;
        setLocalStream(stream);
        sync(stream);
        setMediaIssue(issue);
        return stream;
      } catch {
        if (generation !== generationRef.current) return null;
        sync(null);
        setMediaIssue("devices");
        return null;
      }
    })();
    preparePromiseRef.current = pending;
    void pending.finally(() => {
      if (preparePromiseRef.current === pending) {
        preparePromiseRef.current = null;
        setPreparing(false);
      }
    });
    return pending;
  }, [preferences, sync]);

  useEffect(() => {
    stop();
    setRemoteMicOn(true);
    setRemoteCamOn(true);
    setMediaIssue("none");
    setConnectionPhase("idle");
  }, [options.resetKey, stop]);

  useEffect(() => {
    if (options.previewEnabled) void prepare();
  }, [options.previewEnabled, prepare]);

  useEffect(() => stop, [stop]);

  const start = useCallback((): Promise<boolean> => {
    if (clientRef.current) return Promise.resolve(true);
    if (!options.accessToken) return Promise.resolve(false);
    if (startPromiseRef.current) return startPromiseRef.current;

    const generation = generationRef.current;
    let pending: Promise<boolean>;
    pending = (async () => {
      const stream = localRef.current ?? await prepare();
      if (generation !== generationRef.current || !stream || clientRef.current) return Boolean(clientRef.current);
      const client = new CallRtcClient({
        accessToken: options.accessToken,
        side: options.side,
        iceServers: options.iceServers,
        localStream: stream,
        videoEnabled: videoEnabledRef.current,
        handlers: {
          onCallState: (call) => {
            onCallStateRef.current(call);
            if (isTerminalCallStatus(call.status)) queueMicrotask(stop);
          },
          onRemoteStream: setRemoteStream,
          onRemoteMedia: ({ mic, cam }) => {
            setRemoteMicOn(mic);
            setRemoteCamOn(cam);
          },
          onConnection: trackCallConnection(setConnectionPhase),
          onClosed: stop,
        },
      });
      clientRef.current = client;
      setConnectionPhase("connecting");
      client.start();
      return true;
    })().finally(() => {
      if (startPromiseRef.current === pending) startPromiseRef.current = null;
    });
    startPromiseRef.current = pending;
    return pending;
  }, [options.accessToken, options.iceServers, options.side, prepare, stop]);

  const end = useCallback(() => clientRef.current?.end(), []);
  const restart = useCallback(async () => {
    stop();
    setConnectionPhase("connecting");
    return start();
  }, [start, stop]);

  return {
    localStream,
    remoteStream,
    micOn: devices.micOn,
    camOn: devices.camOn,
    remoteMicOn,
    remoteCamOn,
    mediaIssue,
    connectionPhase,
    preparing,
    prepare,
    start,
    restart,
    end,
    stop,
    toggleMic: devices.toggleMic,
    toggleCam: devices.toggleCam,
  };
}
