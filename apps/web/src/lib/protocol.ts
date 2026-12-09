import type { ClientMessage, ServerMessage } from "@phone-orchestra/shared";
export const SIGNALING_URL = process.env.NEXT_PUBLIC_SIGNALING_URL ?? "ws://localhost:4001";
export function sendMessage(ws: WebSocket | null, message: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}
export function parseServerMessage(raw: string): ServerMessage | null {
  try { return JSON.parse(raw) as ServerMessage; } catch { return null; }
}
