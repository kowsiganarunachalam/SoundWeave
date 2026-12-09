import type { ClientMessage } from "@phone-orchestra/shared";

const ICE_SERVERS: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

export function createSenderPeer(
  receiverId: string,
  stream: MediaStream,
  send: (message: ClientMessage) => void,
  onState: (state: RTCPeerConnectionState) => void
) {
  const pc = new RTCPeerConnection(ICE_SERVERS);
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));
  pc.onicecandidate = (event) => {
    if (event.candidate) send({ type: "signal:relay", targetDeviceId: receiverId, payload: { kind: "ice", candidate: event.candidate } });
  };
  pc.onconnectionstatechange = () => onState(pc.connectionState);
  void pc.createOffer().then(async (offer) => {
    await pc.setLocalDescription(offer);
    send({ type: "signal:relay", targetDeviceId: receiverId, payload: { kind: "offer", description: pc.localDescription } });
  }).catch((error) => console.error("WebRTC offer failed", error));
  return pc;
}

export async function handleReceiverSignal(
  pc: RTCPeerConnection,
  payload: unknown,
  send: (message: ClientMessage) => void,
  controllerId: string
) {
  const data = payload as { kind?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      send({ type: "signal:relay", targetDeviceId: controllerId, payload: { kind: "ice", candidate: event.candidate } });
    }
  };
  if (data.kind === "offer" && data.description) {
    await pc.setRemoteDescription(data.description);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    send({ type: "signal:relay", targetDeviceId: controllerId, payload: { kind: "answer", description: pc.localDescription } });
  } else if (data.kind === "answer" && data.description) {
    await pc.setRemoteDescription(data.description);
  } else if (data.kind === "ice" && data.candidate) {
    try { await pc.addIceCandidate(data.candidate); } catch (error) { console.warn("ICE candidate rejected", error); }
  }
}
export { ICE_SERVERS };
