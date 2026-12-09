"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { DeviceInfo, DeviceRole, PlaybackCommand, ServerMessage } from "@phone-orchestra/shared";
import { SIGNALING_URL, parseServerMessage, sendMessage } from "@/lib/protocol";
import { ServerClock } from "@/lib/clock";
import { prepareStereoAudio, startBuffer, stopBuffer, type PreparedAudio } from "@/lib/audio/controller-audio";
import { createSenderPeer } from "@/lib/webrtc/peer";

const roles: DeviceRole[] = ["FL", "FR"];
type PeerEntry = { pc: RTCPeerConnection; role?: DeviceRole; state: string };
export default function ControllerPage() {
  const wsRef = useRef<WebSocket | null>(null);
  const clock = useRef(new ServerClock());
  const audioRef = useRef<PreparedAudio | null>(null);
  const peers = useRef<Map<string, PeerEntry>>(new Map());
  const [connected, setConnected] = useState(false);
  const [roomId, setRoomId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [fileName, setFileName] = useState("");
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [volume, setVolume] = useState(1);
  const [status, setStatus] = useState("Create a room to pair receivers.");
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [peerStates, setPeerStates] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ws = new WebSocket(SIGNALING_URL);
    wsRef.current = ws;
    ws.onopen = () => { setConnected(true); const ping = () => sendMessage(ws, { type: "ping", sentAt: Date.now() }); ping(); const timer = window.setInterval(ping, 2000); (ws as WebSocket & { _timer?: number })._timer = timer; };
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setError("Cannot connect to signaling server.");
    ws.onmessage = (event) => {
      const msg = parseServerMessage(event.data);
      if (!msg) return;
      if (msg.type === "pong") clock.current.update(msg.sentAt, msg.serverTime);
      if (msg.type === "room:created") { setRoomId(msg.roomId); setDeviceId(msg.deviceId); setStatus("Room created. Join with both phones."); }
      if (msg.type === "room:updated") setDevices(msg.devices);
      if (msg.type === "device:joined") setDevices((old) => [...old.filter((d) => d.deviceId !== msg.device.deviceId), msg.device]);
      if (msg.type === "device:left") { setDevices((old) => old.filter((d) => d.deviceId !== msg.deviceId)); peers.current.get(msg.deviceId)?.pc.close(); peers.current.delete(msg.deviceId); }
      if (msg.type === "device:role-updated" || msg.type === "room:updated") {
        if (msg.type === "room:updated") setDevices(msg.devices);
      }
      if (msg.type === "signal:received") {
        const payload = msg.payload as { kind?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
        const peer = peers.current.get(msg.fromDeviceId);
        if (payload.kind === "answer" && payload.description && peer) void peer.pc.setRemoteDescription(payload.description);
        if (payload.kind === "ice" && payload.candidate && peer) void peer.pc.addIceCandidate(payload.candidate).catch(console.warn);
      }
      if (msg.type === "error") setError(msg.message);
    };
    return () => { const timer = (ws as WebSocket & { _timer?: number })._timer; if (timer) clearInterval(timer); ws.close(); peers.current.forEach((p) => p.pc.close()); audioRef.current?.context.close(); };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const audio = audioRef.current;
      if (audio && playing && audio.source) {
        const elapsed = Math.max(0, audio.context.currentTime - audio.startedAtContextTime);
        setPosition(Math.min(audio.buffer.duration, audio.offsetSeconds + elapsed));
      }
    }, 250);
    return () => clearInterval(timer);
  }, [playing]);

  function createRoom() {
    setError("");
    sendMessage(wsRef.current, { type: "room:create", deviceName: "Controller laptop" });
  }

  async function chooseFile(file?: File) {
    if (!file) return;
    setBusy(true); setError("");
    try {
      stopPlayback();
      audioRef.current?.context.close();
      const prepared = await prepareStereoAudio(file);
      audioRef.current = prepared;
      setFileName(file.name);
      setDuration(prepared.buffer.duration);
      setPosition(0);
      setStatus(`Loaded ${file.name}. Assign receivers to FL and FR.`);
      // Build/rebuild peers for already connected receivers with assigned roles.
      for (const device of devices.filter((d) => d.kind === "receiver" && d.role)) connectDevice(device);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not decode this audio file."); }
    finally { setBusy(false); }
  }

  function connectDevice(device: DeviceInfo) {
    const audio = audioRef.current;
    if (!audio || !device.role || peers.current.has(device.deviceId)) return;
    const stream = device.role === "FL" ? audio.leftDestination.stream : audio.rightDestination.stream;
    const pc = createSenderPeer(device.deviceId, stream, (message) => sendMessage(wsRef.current, message), (state) => {
      setPeerStates((old) => ({ ...old, [device.deviceId]: state }));
    });
    peers.current.set(device.deviceId, { pc, role: device.role, state: "connecting" });
  }

  function assign(device: DeviceInfo, role: DeviceRole) {
    sendMessage(wsRef.current, { type: "device:assign-role", deviceId: device.deviceId, role });
    const old = peers.current.get(device.deviceId);
    old?.pc.close(); peers.current.delete(device.deviceId);
    const updated = { ...device, role };
    if (audioRef.current) window.setTimeout(() => connectDevice(updated), 250);
  }

  function broadcast(command: PlaybackCommand) {
    sendMessage(wsRef.current, { type: "playback:broadcast", command });
  }

  function play() {
    const audio = audioRef.current;
    if (!audio) return setError("Choose an audio file first.");
    if (!devices.some((d) => d.kind === "receiver" && d.role && peers.current.has(d.deviceId))) return setError("Assign a receiver to FL or FR and wait for its WebRTC connection.");
    const startAtServerMs = clock.current.nowServerMs() + 1800;
    const when = audio.context.currentTime + Math.max(0.05, (startAtServerMs - clock.current.nowServerMs()) / 1000);
    startBuffer(audio, position, when, volume);
    broadcast({ action: "play", startAtServerMs, offsetSeconds: position, durationSeconds: audio.buffer.duration });
    setPlaying(true); setStatus("Play scheduled. Verify timing on the actual phones.");
  }
  function pause() {
    const audio = audioRef.current;
    if (!audio) return;
    const offsetSeconds = position;
    stopBuffer(audio);
    broadcast({ action: "pause", atServerMs: clock.current.nowServerMs() + 150, offsetSeconds });
    setPlaying(false); setStatus("Paused.");
  }
  function stopPlayback() {
    const audio = audioRef.current;
    if (audio) stopBuffer(audio);
    broadcast({ action: "stop" });
    setPlaying(false); setPosition(0);
  }
  function seek(value: number) {
    setPosition(value);
    if (playing) {
      const audio = audioRef.current;
      if (!audio) return;
      const startAtServerMs = clock.current.nowServerMs() + 1500;
      const when = audio.context.currentTime + 1.5;
      startBuffer(audio, value, when, volume);
      broadcast({ action: "seek", offsetSeconds: value, startAtServerMs });
    }
  }
  function changeVolume(value: number) {
    setVolume(value);
    if (playing) {
      // Existing source gain is fixed for this playback; next start uses the updated volume.
      setStatus("Volume updated for the next scheduled start.");
    }
  }

  const receiverDevices = devices.filter((d) => d.kind === "receiver");
  const joinUrl = typeof window !== "undefined" && roomId ? `${window.location.origin}/receiver?room=${roomId}` : "";

  return <main className="mx-auto min-h-screen max-w-5xl px-5 py-10">
    <a href="/" className="text-sm text-violet-300">← Home</a>
    <header className="mt-7 flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-xs tracking-[.2em] text-violet-300">PHONE ORCHESTRA / CONTROLLER</p><h1 className="mt-2 text-4xl font-semibold">Your sound system</h1></div>
      <span className={`rounded-full px-3 py-1 text-xs ${connected ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>{connected ? "Signaling online" : "Connecting…"}</span>
    </header>
    <div className="mt-8 grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
      <section className="rounded-2xl border border-white/10 bg-white/[.04] p-6">
        <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Room</h2><button onClick={createRoom} disabled={!connected} className="rounded-lg bg-violet-500 px-4 py-2 text-sm font-medium disabled:opacity-40">Create room</button></div>
        {roomId ? <div className="mt-5 flex flex-wrap items-center gap-5"><div className="rounded-xl bg-white p-3"><QRCodeSVG value={joinUrl} size={132} /></div><div><p className="text-xs text-slate-400">ROOM CODE</p><p className="mt-1 text-3xl font-semibold tracking-[.18em]">{roomId}</p><p className="mt-2 max-w-xs break-all text-xs text-slate-500">{joinUrl}</p></div></div> : <p className="mt-5 text-sm text-slate-400">Create a room, then scan its QR code from each phone.</p>}
        <div className="mt-6 border-t border-white/10 pt-5"><div className="flex justify-between"><h3 className="font-medium">Receivers</h3><span className="text-xs text-slate-500">{receiverDevices.length} connected</span></div>
          <div className="mt-3 space-y-3">{receiverDevices.length === 0 ? <p className="text-sm text-slate-500">No phones joined yet.</p> : receiverDevices.map((d) => <div key={d.deviceId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-950/70 p-3"><div><p className="font-medium">{d.name}</p><p className="text-xs text-slate-500">{peerStates[d.deviceId] ?? "Not connected"} · {d.deviceId.slice(0, 7)}</p></div><select aria-label={`Role for ${d.name}`} value={d.role ?? ""} onChange={(e) => e.target.value && assign(d, e.target.value as DeviceRole)} className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm"><option value="">Unassigned</option>{roles.map((r) => <option key={r} value={r}>{r === "FL" ? "Front Left" : "Front Right"} ({r})</option>)}</select></div>)}</div>
        </div>
      </section>
      <section className="rounded-2xl border border-white/10 bg-white/[.04] p-6">
        <h2 className="text-xl font-semibold">Audio source</h2>
        <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-slate-950/60 px-4 py-8 text-center hover:border-violet-400">
          <span className="text-3xl">♫</span><span className="mt-2 font-medium">{fileName || "Choose an audio file"}</span><span className="mt-1 text-xs text-slate-500">MP3, WAV, M4A/AAC (browser-decoder dependent)</span>
          <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac" className="sr-only" onChange={(e) => void chooseFile(e.target.files?.[0])} />
        </label>
        {busy && <p className="mt-3 text-sm text-violet-300">Decoding audio…</p>}
        <div className="mt-6"><div className="flex justify-between text-xs text-slate-400"><span>{formatTime(position)}</span><span>{formatTime(duration)}</span></div><input aria-label="Playback position" type="range" min={0} max={Math.max(duration, .01)} step=".1" value={Math.min(position, duration || 0)} onChange={(e) => seek(Number(e.target.value))} className="mt-2 w-full accent-violet-400" /></div>
        <div className="mt-5 flex items-center gap-3"><button onClick={play} disabled={!fileName || busy} className="rounded-lg bg-violet-500 px-5 py-3 font-medium disabled:opacity-40">▶ Play</button><button onClick={pause} disabled={!playing} className="rounded-lg border border-white/15 px-5 py-3 disabled:opacity-40">Ⅱ Pause</button><button onClick={stopPlayback} className="rounded-lg border border-white/15 px-5 py-3">■ Stop</button></div>
        <div className="mt-6"><div className="flex justify-between text-sm"><label htmlFor="volume">Master volume</label><span>{Math.round(volume * 100)}%</span></div><input id="volume" type="range" min="0" max="1" step=".01" value={volume} onChange={(e) => changeVolume(Number(e.target.value))} className="mt-2 w-full accent-violet-400" /></div>
      </section>
    </div>
    <div className="mt-5 rounded-xl border border-white/10 bg-white/[.03] p-4 text-sm text-slate-400"><span className="text-violet-300">Status:</span> {status}<p className="mt-1 text-xs text-slate-500">Synchronization is experimental. WebRTC and browser audio hardware can introduce different delays; measure with real devices.</p>{error && <p role="alert" className="mt-2 text-rose-300">{error}</p>}</div>
  </main>;
}
function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
