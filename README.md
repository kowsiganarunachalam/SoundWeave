# Phone Orchestra

Phone Orchestra is a web-first prototype for routing a local stereo audio file from one controller to multiple browser receivers.

## What is included

- Next.js + React + TypeScript controller and receiver pages.
- Node.js WebSocket signaling server with in-memory rooms.
- QR code room pairing.
- WebRTC peer connection per receiver.
- Web Audio API decoding and left/right channel separation.
- Controller playback controls (play, pause, stop, seek) and master volume.
- Receiver-side playback scheduling using a shared server-clock estimate and a scheduled gain ramp.
- Device registration and Front Left / Front Right role assignment.

## Important limitations

This is a prototype, not a certified multi-room or home-theater system. WebRTC's jitter buffers and browser/device audio hardware introduce latency variation. The shared clock and scheduled receiver unmute reduce start-time differences, but do not guarantee sample-accurate synchronization. Actual synchronization must be measured with the target phones and network. Drift correction, latency calibration, TURN infrastructure, native receiver apps, surround presets, LFE handling, streaming integrations, and production security are not implemented.

Browser audio playback requires a user gesture on receiver devices. Keep the receiver page open and the screen awake during tests. Mobile browsers may suspend audio when backgrounded or locked.

## Requirements

- Node.js 20.9+ and npm.
- Laptop and phones on the same Wi-Fi for local testing.
- For phone access, use the laptop's LAN IPv4 address and allow inbound TCP ports 3000 and 4001 through the private-network firewall.
- For non-localhost browser access, HTTPS/WSS is recommended and often required for browser APIs.

## Install and run

From the repository root:

```bash
npm install
```

Copy `.env.example` to `.env.local` in the repository root. For phone testing, set the signaling URL to the laptop's LAN IP:

```env
NEXT_PUBLIC_SIGNALING_URL=ws://192.168.1.25:4001
```

Start both services:

```bash
npm run dev
```

Open:
- Home: http://localhost:3000
- Controller: http://localhost:3000/controller
- Receiver: http://localhost:3000/receiver

On phones, open `http://YOUR_LAPTOP_LAN_IP:3000/receiver`.

## First test

1. Start the app and open `/controller` on the laptop.
2. Create a room and show its QR code.
3. On each phone, scan the QR code or enter the room ID on `/receiver`.
4. Tap **Enable audio** on each receiver (browser autoplay policy).
5. On the controller, assign one phone to FL and the other to FR.
6. Choose an MP3/WAV/M4A file and press Play.
7. Listen and test with a short click track or test recording. Do not assume synchronized playback is correct until measured.

## Troubleshooting

- **Cannot connect:** ensure `npm run dev` is running and the WebSocket URL points to the laptop LAN IP, not `localhost`, on phones.
- **Phones cannot load page:** check same Wi-Fi and firewall rules for port 3000.
- **Audio does not start:** tap Enable audio on receiver first; keep page foregrounded.
- **No peer connection:** local networks that block peer-to-peer UDP may require a TURN server. Add TURN credentials to the WebRTC configuration before remote-network use.
- **Room disappeared:** rooms are held in memory and disappear when the server restarts or the last participant leaves.

## Project layout

```text
apps/web       Next.js frontend
apps/server    WebSocket signaling server
packages/shared shared TypeScript protocol
```

## Security

Development only. Room IDs are not authentication. Before public deployment add authenticated room ownership, origin validation, schema validation, rate limits, room expiry, WSS, TURN credentials management, and abuse controls.
