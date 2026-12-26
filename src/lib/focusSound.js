// Sounds for studying, made in the browser so that nothing has to be downloaded.

export const NOISES = [
  { id: "off", label: "Off" },
  { id: "brown", label: "Deep, like a waterfall" },
  { id: "white", label: "Bright, like steady rain" },
];

let context = null;
const buffers = new Map();

/** Browsers keep sound off until the student has clicked something, so this may only work later. */
function getContext() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  context ??= new AudioContext();
  if (context.state === "suspended") context.resume().catch(() => {});
  return context;
}

/** Fills `samples` with noise whose end runs into its beginning, so that the loop can't be heard. */
export function fillNoise(samples, kind, fade, random = Math.random) {
  const raw = new Float32Array(samples.length + fade);
  let last = 0;
  for (let index = 0; index < raw.length; index += 1) {
    const white = random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    raw[index] = kind === "brown" ? last * 3.5 : white * 0.3;
  }
  for (let index = 0; index < samples.length; index += 1) {
    const mix = index < fade ? index / fade : 1;
    samples[index] = raw[index] * mix + (index < fade ? raw[samples.length + index] * (1 - mix) : 0);
  }
  return samples;
}

/** Plays a noise until stopped. Returns `{ setVolume, stop }`, or null when there is no sound. */
export function playNoise(kind, volume) {
  const audio = kind === "off" ? null : getContext();
  if (!audio) return null;
  if (!buffers.has(kind)) {
    const buffer = audio.createBuffer(1, audio.sampleRate * 6, audio.sampleRate);
    fillNoise(buffer.getChannelData(0), kind, audio.sampleRate / 2);
    buffers.set(kind, buffer);
  }
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  source.buffer = buffers.get(kind);
  source.loop = true;
  gain.gain.value = 0;
  source.connect(gain).connect(audio.destination);
  source.start();
  const setVolume = (value) => gain.gain.setTargetAtTime(value / 100, audio.currentTime, 0.2);
  setVolume(volume);
  return {
    setVolume,
    stop: () => {
      gain.gain.setTargetAtTime(0, audio.currentTime, 0.1);
      source.stop(audio.currentTime + 0.5);
    },
  };
}

/** Two soft notes for the start or end of a break. */
export function playChime() {
  const audio = getContext();
  if (!audio) return;
  [523.25, 783.99].forEach((frequency, index) => {
    const start = audio.currentTime + index * 0.25;
    const note = audio.createOscillator();
    const gain = audio.createGain();
    note.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.2, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 1.2);
    note.connect(gain).connect(audio.destination);
    note.start(start);
    note.stop(start + 1.3);
  });
}
