"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { DeviceInfo, PlaybackCommand, ServerMessage } from "@phone-orchestra/shared";
import { SIGNALING_URL, parseServerMessage, sendMessage } from "@/lib/protocol";
import { ServerClock } from "@/lib/clock";
import { attachReceiverStream, scheduleReceiverGain, type ReceiverAudio } from "@/lib/audio/receiver-audio";
import { handleReceiverSignal, ICE_SERVERS } from "@/lib/webrtc/peer";

function ReceiverContent() {
  const params = useSearchParams();
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const audioRef = useRef<ReceiverAudio | null>(null);
  const clock = useRef(new ServerClock());
  const pendingStream = useRef<MediaStream | null>(null);
  const [connected, setConnected] = useState(false);
  const [joined, setJoined] = useState(false);
  const [roomId, setRoomId] = useState(params.get("room") ?? "");
  const [name, setName] = useState(typeof navigator !== "undefined" ? `Phone ${navigator.userAgent.includes("iPhone") ? "iPhone" : "Receiver"}` : "Receiver");
  const [deviceId, setDeviceId] = useState("");
  const [role, setRole] = useState<string>("Not assigned");
  const [peerState, setPeerState] = useState("Waiting for controller");
  const [error, setError] = useState("");
  const [audioEnabled, setAudioEnabled] = useState(false);
  const audioElement = useRef<HTMLAudioElement>(null);
  const deviceIdRef = useRef(deviceId);
  const audioEnabledRef = useRef(audioEnabled);
  deviceIdRef.current = deviceId;
  audioEnabledRef.current = audioEnabled;

  useEffect(() => {
    const ws = new WebSocket(SIGNALING_URL);
    wsRef.current = ws;
    ws.onopen = () => { setConnected(true); sendMessage(ws, { type: "ping", sentAt: Date.now() }); };
    ws.onclose = () => { setConnected(false); setJoined(false); setPeerState("Disconnected"); };
    ws.onerror = () => setError("Cannot connect to signaling server. Check the URL and Wi-Fi.");
    ws.onmessage = (event) => {
      const msg = parseServerMessage(event.data);
      if (!msg) return;
      if (msg.type === "pong") clock.current.update(msg.sentAt, msg.serverTime);
      if (msg.type === "room:joined") { setJoined(true); setDeviceId(msg.deviceId); setRoomId(msg.roomId); }
      if (msg.type === "room:updated") {
        const self = msg.devices.find((d: DeviceInfo) => d.deviceId === deviceIdRef.current);
        if (self?.role) setRole(self.role === "FL" ? "Front Left" : self.role === "FR" ? "Front Right" : self.role);
      }
      if (msg.type === "device:role-updated" && msg.deviceId === deviceIdRef.current) setRole(msg.role ?? "Not assigned");
      if (msg.type === "signal:received") {
        const payload = msg.payload as { kind?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
        if (payload.kind === "offer" && !pcRef.current) {
          const pc = new RTCPeerConnection(ICE_SERVERS);
          pcRef.current = pc;
          pc.ontrack = (trackEvent) => {
            pendingStream.current = trackEvent.streams[0] ?? new MediaStream([trackEvent.track]);
            setPeerState("Audio stream received");
            if (audioEnabledRef.current && audioElement.current) void activateStream(pendingStream.current, audioElement.current);
          };
          pc.onconnectionstatechange = () => setPeerState(`WebRTC ${pc.connectionState}`);
          void handleReceiverSignal(pc, msg.payload, (m) => sendMessage(wsRef.current, m), msg.fromDeviceId).catch((e) => setError(String(e)));
        } else if (pcRef.current) {
          void handleReceiverSignal(pcRef.current, msg.payload, (m) => sendMessage(wsRef.current, m), msg.fromDeviceId).catch((e) => setError(String(e)));
        }
      }
      if (msg.type === "playback:command") applyPlayback(msg.command);
      if (msg.type === "error") setError(msg.message);
    };
    const pingTimer = window.setInterval(() => sendMessage(ws, { type: "ping", sentAt: Date.now() }), 2000);
    return () => { clearInterval(pingTimer); ws.close(); pcRef.current?.close(); audioRef.current?.context.close(); };
  }, []);

  async function activateStream(stream: MediaStream, element: HTMLAudioElement) {
    try {
      if (audioRef.current) return;
      audioRef.current = await attachReceiverStream(stream, element);
      setAudioEnabled(true);
      setPeerState("Audio ready · waiting for playback");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not enable audio."); }
  }

  async function enableAudio() {
    try {
      const context = new AudioContext();
      await context.resume();
      await context.close();
      setAudioEnabled(true);
      if (pendingStream.current && audioElement.current) await activateStream(pendingStream.current, audioElement.current);
      else setPeerState("Audio permission enabled · waiting for controller stream");
    } catch { setError("Tap Enable audio again to allow browser playback."); }
  }

  function applyPlayback(command: PlaybackCommand) {
    const audio = audioRef.current;
    if (!audio) { setPeerState("Playback command received · waiting for audio stream"); return; }
    const nowServer = clock.current.nowServerMs();
    if (command.action === "play" || command.action === "seek") {
      const startAt = command.startAtServerMs;
      const delaySeconds = Math.max(0, (startAt - nowServer) / 1000);
      scheduleReceiverGain(audio, audio.context.currentTime + delaySeconds, true);
      setPeerState(`Scheduled playback · clock offset ${clock.current.offset.toFixed(1)} ms`);
    } else if (command.action === "pause") {
      const delaySeconds = Math.max(0, (command.atServerMs - nowServer) / 1000);
      scheduleReceiverGain(audio, audio.context.currentTime + delaySeconds, false);
      setPeerState("Pause scheduled");
    } else {
      scheduleReceiverGain(audio, audio.context.currentTime, false);
      setPeerState("Stopped");
    }
  }

  function join() {
    setError("");
    sendMessage(wsRef.current, { type: "room:join", roomId, deviceName: name });
  }

  return <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-10">
    <a href="/" className="text-sm text-violet-300">← Home</a>
    <div className="mt-8"><p className="text-xs tracking-[.2em] text-violet-300">PHONE ORCHESTRA / RECEIVER</p><h1 className="mt-2 text-4xl font-semibold">Join the orchestra</h1><p className="mt-3 text-slate-400">Use this device as one speaker in your sound system.</p></div>
    <section className="mt-7 rounded-2xl border border-white/10 bg-white/[.04] p-6">
      <p className={`text-xs ${connected ? "text-emerald-300" : "text-amber-300"}`}>{connected ? "Signaling connected" : "Connecting…"}</p>
      <label className="mt-5 block text-sm text-slate-400" htmlFor="deviceName">Device name</label><input id="deviceName" value={name} onChange={(e) => setName(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-slate-950 px-4 py-3 outline-none focus:border-violet-400" />
      <label className="mt-4 block text-sm text-slate-400" htmlFor="room">Room ID</label><input id="room" value={roomId} onChange={(e) => setRoomId(e.target.value.toUpperCase())} placeholder="ROOM CODE" className="mt-2 w-full rounded-lg border border-white/10 bg-slate-950 px-4 py-3 uppercase tracking-widest outline-none focus:border-violet-400" />
      <button onClick={join} disabled={!connected || !roomId.trim() || joined} className="mt-4 w-full rounded-lg bg-violet-500 px-5 py-3 font-medium disabled:opacity-40">{joined ? "Joined room" : "Join room"}</button>
      {joined && <div className="mt-5 rounded-xl bg-slate-950 p-4"><p className="text-xs text-slate-500">ASSIGNED SPEAKER</p><p className="mt-1 text-2xl font-semibold">{role}</p><p className="mt-2 text-xs text-slate-400">Device ID: {deviceId.slice(0, 8)}</p></div>}
      <button onClick={() => void enableAudio()} className="mt-4 w-full rounded-lg border border-white/15 px-5 py-3 font-medium">{audioEnabled ? "Audio permission enabled" : "Enable audio"}</button>
      <div className="mt-5 rounded-xl bg-slate-950/70 p-4"><p className="text-xs text-slate-500">CONNECTION / PLAYBACK STATUS</p><p className="mt-1 text-sm text-slate-200">{peerState}</p></div>
      <audio ref={audioElement} playsInline className="hidden" />
      {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
    </section>
    <p className="mt-5 text-xs leading-5 text-slate-500">Keep this page open and the phone awake. Browser backgrounding and power management may interrupt audio. Synchronization must be validated on your actual devices.</p>
  </main>;
}
export default function ReceiverPage() {
  return <Suspense fallback={<main className="p-8 text-slate-300">Loading receiver…</main>}><ReceiverContent /></Suspense>;
}
