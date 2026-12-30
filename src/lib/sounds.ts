// Sound effects, made on the spot with the Web Audio API. Every one is a few
// oscillators written for this app: no samples, no files to license.
// Browsers only allow sound after a tap or key press, so nothing plays before.

type Wave = OscillatorType;
type Note = { at: number; freq: number; to?: number; len: number; wave?: Wave; vol?: number };
type Hiss = { at: number; len: number; from: number; to: number; vol: number };
type Score = { notes: Note[]; hiss?: Hiss[] };

const run = (freqs: number[], step: number, len: number, wave: Wave = "square", vol = 0.07): Note[] =>
  freqs.map((freq, i) => ({ at: i * step, freq, len, wave, vol }));

export const SOUNDS = {
  /** A tick for moving between pages. */
  click: { notes: [{ at: 0, freq: 1500, to: 900, len: 0.025, wave: "square", vol: 0.03 }] },
  /** A task checked off: three quick steps up and a bell. */
  done: { notes: [...run([523, 659, 784], 0.065, 0.09), { at: 0.2, freq: 1568, len: 0.5, wave: "sine", vol: 0.13 }] },
  /** Everything due today is finished. */
  fanfare: {
    notes: [
      ...run([523, 523, 523, 698], 0.11, 0.1, "square", 0.06),
      { at: 0.5, freq: 880, len: 0.16, wave: "square", vol: 0.06 },
      { at: 0.68, freq: 1047, len: 0.7, wave: "square", vol: 0.06 },
      { at: 0.68, freq: 698, len: 0.7, wave: "triangle", vol: 0.12 },
      { at: 0.68, freq: 349, len: 0.7, wave: "triangle", vol: 0.14 },
    ],
  },
  /** Something new. */
  add: { notes: [{ at: 0, freq: 440, to: 880, len: 0.09, wave: "triangle", vol: 0.18 }, { at: 0.08, freq: 1175, len: 0.1, wave: "triangle", vol: 0.13 }] },
  /** Saved a change. */
  save: { notes: [{ at: 0, freq: 784, len: 0.05, wave: "triangle", vol: 0.13 }, { at: 0.06, freq: 988, len: 0.08, wave: "triangle", vol: 0.13 }] },
  /** Deleted: paper into a bin. */
  remove: { notes: [{ at: 0.04, freq: 330, to: 90, len: 0.2, wave: "triangle", vol: 0.18 }], hiss: [{ at: 0, len: 0.17, from: 3200, to: 500, vol: 0.09 }] },
  /** Tape running backwards. */
  undo: { notes: run([988, 784, 659, 523], 0.05, 0.06, "triangle", 0.14) },
  /** Your message leaves. */
  send: { notes: [{ at: 0, freq: 520, to: 1300, len: 0.13, wave: "sine", vol: 0.13 }], hiss: [{ at: 0, len: 0.14, from: 700, to: 4200, vol: 0.05 }] },
  /** Your agent did or said something. */
  message: { notes: [{ at: 0, freq: 1319, len: 0.13, wave: "sine", vol: 0.16 }, { at: 0.12, freq: 988, len: 0.32, wave: "sine", vol: 0.16 }] },
  /** Your agent came online: a door opens. */
  arrive: { notes: [{ at: 0, freq: 95, to: 260, len: 0.24, wave: "sawtooth", vol: 0.05 }, { at: 0.26, freq: 659, len: 0.14, wave: "sine", vol: 0.12 }, { at: 0.38, freq: 880, len: 0.3, wave: "sine", vol: 0.12 }] },
  /** Your agent left: the door shuts. */
  leave: { notes: [{ at: 0, freq: 240, to: 90, len: 0.2, wave: "sawtooth", vol: 0.05 }, { at: 0.2, freq: 70, len: 0.12, wave: "square", vol: 0.1 }], hiss: [{ at: 0.2, len: 0.07, from: 900, to: 200, vol: 0.14 }] },
  /** That didn't work. */
  error: { notes: [{ at: 0, freq: 196, len: 0.13, wave: "square", vol: 0.07 }, { at: 0.16, freq: 147, len: 0.24, wave: "square", vol: 0.07 }] },
  /** Signing on: a dial tone, a few digits, a handshake, and you're in. */
  dial: {
    notes: [
      { at: 0, freq: 350, len: 0.22, wave: "sine", vol: 0.08 },
      { at: 0, freq: 440, len: 0.22, wave: "sine", vol: 0.08 },
      ...[[697, 1209], [770, 1336], [852, 1477], [941, 1336], [770, 1209]].flatMap(([a, b], i): Note[] => [
        { at: 0.28 + i * 0.09, freq: a, len: 0.06, wave: "sine", vol: 0.08 },
        { at: 0.28 + i * 0.09, freq: b, len: 0.06, wave: "sine", vol: 0.08 },
      ]),
      { at: 0.82, freq: 2100, to: 1200, len: 0.2, wave: "sawtooth", vol: 0.03 },
      { at: 1.02, freq: 1300, to: 2300, len: 0.18, wave: "sawtooth", vol: 0.03 },
    ],
    hiss: [{ at: 1.05, len: 0.4, from: 1500, to: 2600, vol: 0.06 }],
  },
  /** You're in. */
  welcome: { notes: [...run([392, 523, 659], 0.1, 0.3, "triangle", 0.12), { at: 0.3, freq: 784, len: 0.6, wave: "triangle", vol: 0.14 }, { at: 0.3, freq: 1568, len: 0.5, wave: "sine", vol: 0.05 }] },
} satisfies Record<string, Score>;

export type SoundName = keyof typeof SOUNDS;

const KEY = "hyperpolymath-muted";
const listeners = new Set<() => void>();
let audio: AudioContext | null = null;

export function isMuted() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(KEY, muted ? "1" : "0");
  } catch {
    // Private windows may refuse storage. The choice then lasts for this page.
  }
  listeners.forEach((l) => l());
}

export function onMuteChange(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function perform(ctx: AudioContext, score: Score) {
  const start = ctx.currentTime + 0.01;
  for (const n of score.notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = start + n.at;
    osc.type = n.wave ?? "sine";
    osc.frequency.setValueAtTime(n.freq, t);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t + n.len);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(n.vol ?? 0.1, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + n.len + 0.02);
  }
  for (const h of score.hiss ?? []) {
    const t = start + h.at;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * h.len), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(h.from, t);
    filter.frequency.exponentialRampToValueAtTime(h.to, t + h.len);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(h.vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + h.len);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
  }
}

/** Play a sound, unless muted or the browser hasn't allowed sound yet. */
export function play(name: SoundName) {
  if (typeof window === "undefined" || isMuted()) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    if (ctx.state === "running") perform(ctx, SOUNDS[name]);
    else void ctx.resume().then(() => perform(ctx, SOUNDS[name]));
  } catch {
    // No audio device. The app works the same without it.
  }
}
