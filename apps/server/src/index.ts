import { randomUUID, randomBytes } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import type { ClientMessage, DeviceInfo, ServerMessage } from "@phone-orchestra/shared";

interface Client { ws: WebSocket; device: DeviceInfo; roomId?: string }
interface Room { roomId: string; clients: Map<string, Client>; createdAt: number }
const port = Number(process.env.PORT ?? 4001);
const host = process.env.HOST ?? "0.0.0.0";
const rooms = new Map<string, Room>();
const clients = new Map<WebSocket, Client>();
const wss = new WebSocketServer({ host, port });

function send(ws: WebSocket, message: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}
function snapshot(room: Room): DeviceInfo[] {
  return [...room.clients.values()].map(({ device }) => ({ ...device }));
}
function broadcast(room: Room, message: ServerMessage, except?: WebSocket) {
  for (const client of room.clients.values()) if (client.ws !== except) send(client.ws, message);
}
function error(ws: WebSocket, message: string) { send(ws, { type: "error", message }); }
function leave(client: Client) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (room) {
    room.clients.delete(client.device.deviceId);
    broadcast(room, { type: "device:left", deviceId: client.device.deviceId });
    broadcast(room, { type: "room:updated", roomId: room.roomId, devices: snapshot(room) });
    if (!room.clients.size) rooms.delete(room.roomId);
  }
  client.roomId = undefined;
}
wss.on("connection", (ws) => {
  const client: Client = { ws, device: { deviceId: randomUUID(), name: "Unnamed", kind: "unknown", joinedAt: Date.now() } };
  clients.set(ws, client);
  ws.on("message", (raw) => {
    let msg: ClientMessage;
    try { msg = JSON.parse(raw.toString()) as ClientMessage; } catch { return error(ws, "Invalid JSON."); }
    switch (msg.type) {
      case "room:create": {
        if (!msg.deviceName.trim()) return error(ws, "Device name is required.");
        leave(client);
        const roomId = randomBytes(4).toString("hex").toUpperCase();
        const room: Room = { roomId, clients: new Map(), createdAt: Date.now() };
        rooms.set(roomId, room);
        client.device.name = msg.deviceName.trim().slice(0, 48);
        client.device.kind = "controller";
        client.device.role = undefined;
        client.roomId = roomId;
        room.clients.set(client.device.deviceId, client);
        send(ws, { type: "room:created", roomId, deviceId: client.device.deviceId, serverTime: Date.now() });
        send(ws, { type: "room:updated", roomId, devices: snapshot(room) });
        break;
      }
      case "room:join": {
        const room = rooms.get(msg.roomId.trim().toUpperCase());
        if (!room) return error(ws, "Room not found. Check the room ID.");
        if (!msg.deviceName.trim()) return error(ws, "Device name is required.");
        leave(client);
        client.device.name = msg.deviceName.trim().slice(0, 48);
        client.device.kind = "receiver";
        client.device.role = undefined;
        client.roomId = room.roomId;
        room.clients.set(client.device.deviceId, client);
        send(ws, { type: "room:joined", roomId: room.roomId, deviceId: client.device.deviceId, devices: snapshot(room), serverTime: Date.now() });
        broadcast(room, { type: "device:joined", device: { ...client.device } }, ws);
        broadcast(room, { type: "room:updated", roomId: room.roomId, devices: snapshot(room) });
        break;
      }
      case "room:leave": leave(client); break;
      case "device:assign-role": {
        if (!client.roomId) return error(ws, "Join a room first.");
        const room = rooms.get(client.roomId);
        const target = room?.clients.get(msg.deviceId);
        if (!room || !target) return error(ws, "Target device is not in this room.");
        target.device.role = msg.role ?? undefined;
        broadcast(room, { type: "device:role-updated", deviceId: msg.deviceId, role: msg.role });
        broadcast(room, { type: "room:updated", roomId: room.roomId, devices: snapshot(room) });
        break;
      }
      case "signal:relay": {
        if (!client.roomId) return error(ws, "Join a room before signaling.");
        const target = rooms.get(client.roomId)?.clients.get(msg.targetDeviceId);
        if (!target) return error(ws, "Signaling target is not connected.");
        send(target.ws, { type: "signal:received", fromDeviceId: client.device.deviceId, payload: msg.payload });
        break;
      }
      case "playback:broadcast": {
        if (!client.roomId) return error(ws, "Create or join a room first.");
        const room = rooms.get(client.roomId);
        if (room) broadcast(room, { type: "playback:command", command: msg.command, serverTime: Date.now() }, ws);
        break;
      }
      case "ping": send(ws, { type: "pong", sentAt: msg.sentAt, serverTime: Date.now() }); break;
      default: error(ws, "Unsupported message.");
    }
  });
  ws.on("close", () => { leave(client); clients.delete(ws); });
  ws.on("error", (err) => console.error("[ws]", err.message));
});
wss.on("listening", () => console.log(`[signaling] listening on ws://${host}:${port}`));
