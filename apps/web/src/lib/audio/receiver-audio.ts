export interface ReceiverAudio {
  context: AudioContext;
  element: HTMLAudioElement;
  source: MediaStreamAudioSourceNode;
  gain: GainNode;
}
export async function attachReceiverStream(stream: MediaStream, element: HTMLAudioElement): Promise<ReceiverAudio> {
  const context = new AudioContext({ latencyHint: "interactive" });
  await context.resume();
  const source = context.createMediaStreamSource(stream);
  const gain = context.createGain();
  gain.gain.value = 0;
  source.connect(gain);
  gain.connect(context.destination);
  element.srcObject = stream;
  element.muted = true; // Audio is routed through Web Audio gain for scheduled unmute.
  try { await element.play(); } catch { /* receiver must tap Enable audio */ }
  return { context, element, source, gain };
}
export function scheduleReceiverGain(audio: ReceiverAudio, targetContextTime: number, enabled: boolean) {
  const now = audio.context.currentTime;
  audio.gain.gain.cancelScheduledValues(now);
  audio.gain.gain.setValueAtTime(audio.gain.gain.value, now);
  audio.gain.gain.setTargetAtTime(enabled ? 1 : 0, Math.max(now, targetContextTime), 0.012);
}
