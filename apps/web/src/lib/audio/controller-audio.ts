export interface PreparedAudio {
  context: AudioContext;
  buffer: AudioBuffer;
  leftDestination: MediaStreamAudioDestinationNode;
  rightDestination: MediaStreamAudioDestinationNode;
  source: AudioBufferSourceNode | null;
  master: GainNode;
  startedAtContextTime: number;
  offsetSeconds: number;
}
export async function prepareStereoAudio(file: File): Promise<PreparedAudio> {
  const context = new AudioContext({ latencyHint: "interactive" });
  await context.resume();
  const bytes = await file.arrayBuffer();
  const buffer = await context.decodeAudioData(bytes);
  const leftDestination = context.createMediaStreamDestination();
  const rightDestination = context.createMediaStreamDestination();
  const master = context.createGain();
  return {
    context, buffer, leftDestination, rightDestination, source: null, master,
    startedAtContextTime: 0, offsetSeconds: 0
  };
}
export function startBuffer(audio: PreparedAudio, offsetSeconds: number, when: number, volume = 1) {
  audio.source?.stop();
  const source = audio.context.createBufferSource();
  const splitter = audio.context.createChannelSplitter(2);
  const leftGain = audio.context.createGain();
  const rightGain = audio.context.createGain();
  source.buffer = audio.buffer;
  source.connect(splitter);
  if (audio.buffer.numberOfChannels === 1) {
    source.connect(leftGain);
    source.connect(rightGain);
  } else {
    source.connect(splitter);
    splitter.connect(leftGain, 0);
    splitter.connect(rightGain, 1);
  }
  leftGain.connect(audio.leftDestination);
  rightGain.connect(audio.rightDestination);
  leftGain.gain.value = volume;
  rightGain.gain.value = volume;
  source.start(when, Math.max(0, Math.min(offsetSeconds, audio.buffer.duration)));
  audio.source = source;
  audio.startedAtContextTime = when;
  audio.offsetSeconds = Math.max(0, offsetSeconds);
  return source;
}
export function stopBuffer(audio: PreparedAudio) {
  try { audio.source?.stop(); } catch {}
  audio.source = null;
}
