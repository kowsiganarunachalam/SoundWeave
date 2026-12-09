export type DeviceRole = "FL" | "FR" | "C" | "SL" | "SR" | "RL" | "RR" | "LFE" | "TFL" | "TFR" | "TRL" | "TRR";
export type DeviceKind = "controller" | "receiver" | "unknown";
export interface DeviceInfo {
  deviceId: string;
  name: string;
  kind: DeviceKind;
  role?: DeviceRole;
  joinedAt: number;
}
export type PlaybackCommand =
  | { action: "play"; startAtServerMs: number; offsetSeconds: number; durationSeconds: number }
  | { action: "pause"; atServerMs: number; offsetSeconds: number }
  | { action: "stop" }
  | { action: "seek"; offsetSeconds: number; startAtServerMs: number };
export type ClientMessage =
  | { type: "room:create"; deviceName: string }
  | { type: "room:join"; roomId: string; deviceName: string }
  | { type: "room:leave" }
  | { type: "device:assign-role"; deviceId: string; role: DeviceRole | null }
  | { type: "signal:relay"; targetDeviceId: string; payload: unknown }
  | { type: "playback:broadcast"; command: PlaybackCommand }
  | { type: "ping"; sentAt: number };
export type ServerMessage =
  | { type: "room:created"; roomId: string; deviceId: string; serverTime: number }
  | { type: "room:joined"; roomId: string; deviceId: string; devices: DeviceInfo[]; serverTime: number }
  | { type: "room:updated"; roomId: string; devices: DeviceInfo[] }
  | { type: "device:joined"; device: DeviceInfo }
  | { type: "device:left"; deviceId: string }
  | { type: "device:role-updated"; deviceId: string; role: DeviceRole | null }
  | { type: "signal:received"; fromDeviceId: string; payload: unknown }
  | { type: "playback:command"; command: PlaybackCommand; serverTime: number }
  | { type: "pong"; sentAt: number; serverTime: number }
  | { type: "error"; message: string };
