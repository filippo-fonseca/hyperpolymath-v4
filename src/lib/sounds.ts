// Sound effects, made on the spot with the Web Audio API. Every one is a few
// oscillators written for this app: no samples, no files to license.
// Browsers only allow sound after a tap or key press, so nothing plays before.

type Wave = OscillatorType;
type Note = { at: number; freq: number; to?: number; len: number; wave?: Wave; vol?: number; hold?: boolean };
type Hiss = { at: number; len: number; from: number; to: number; vol: number; hold?: boolean };
type Score = { notes: Note[]; hiss?: Hiss[] };

const run = (freqs: number[], step: number, len: number, wave: Wave = "square", vol = 0.07): Note[] =>
  freqs.map((freq, i) => ({ at: i * step, freq, len, wave, vol }));

/** Two or more steady tones at once, the way a phone line makes them. */
const chord = (at: number, len: number, freqs: number[], vol: number): Note[] => freqs.map((freq) => ({ at, freq, len, wave: "sine", vol, hold: true }));

const KEYPAD = [[697, 1209], [770, 1336], [852, 1477], [941, 1336], [770, 1209], [697, 1477], [852, 1336]];

/** When each part of `dialup` starts, in seconds, so a screen can follow along. */
export const DIALUP = { dial: 0, ring: 1.45, shake: 2.25, noise: 4.1, end: 5.9 } as const;

/** A whole modem call, played from scratch: every tone is one a real modem used. */
const dialup: Score = {
  notes: [
    ...chord(DIALUP.dial, 0.5, [350, 440], 0.07),
    ...KEYPAD.flatMap((pair, i) => chord(0.6 + i * 0.11, 0.075, pair, 0.07)),
    ...chord(DIALUP.ring, 0.6, [440, 480], 0.05),
    // The other end picks up and holds its answer tone.
    { at: DIALUP.shake, freq: 2100, len: 0.5, wave: "sine", vol: 0.06, hold: true },
    ...chord(2.8, 0.12, [1375, 2002], 0.05),
    { at: 2.92, freq: 1529, len: 0.08, wave: "sine", vol: 0.07, hold: true },
    // Both ends chatter between two pitches.
    ...Array.from({ length: 16 }, (_, i): Note => ({ at: 3.04 + i * 0.026, freq: [1180, 980, 1850, 1650][(i * 7 + (i >> 1)) % 4], len: 0.026, wave: "square", vol: 0.025, hold: true })),
    // The two famous bongs.
    { at: 3.5, freq: 1200, to: 560, len: 0.27, wave: "sawtooth", vol: 0.045 },
    { at: 3.5, freq: 2400, to: 1120, len: 0.27, wave: "sine", vol: 0.05 },
    { at: 3.79, freq: 1300, to: 600, len: 0.27, wave: "sawtooth", vol: 0.045 },
    { at: 3.79, freq: 2600, to: 1200, len: 0.27, wave: "sine", vol: 0.05 },
    ...chord(DIALUP.noise, 0.55, [600, 1200, 1800, 2400], 0.012),
  ],
  hiss: [
    { at: DIALUP.ring + 0.72, len: 0.03, from: 2500, to: 900, vol: 0.12 },
    { at: DIALUP.noise, len: 0.5, from: 1700, to: 1900, vol: 0.1, hold: true },
    { at: 4.64, len: 0.24, from: 900, to: 3000, vol: 0.12, hold: true },
    { at: 4.92, len: 0.9, from: 2000, to: 1700, vol: 0.13, hold: true },
  ],
};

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
  /** Starting up: the whole call, from dial tone to static. */
  dialup,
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

/** Schedule a score. Returns a way to hang up early. */
function perform(ctx: AudioContext, score: Score) {
  const out = ctx.createGain();
  out.connect(ctx.destination);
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
    if (n.hold) gain.gain.setValueAtTime(n.vol ?? 0.1, t + n.len - 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(gain).connect(out);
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
    if (h.hold) gain.gain.setValueAtTime(h.vol, t + h.len - 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + h.len);
    src.connect(filter).connect(gain).connect(out);
    src.start(t);
  }
  return () => {
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    window.setTimeout(() => out.disconnect(), 200);
  };
}

/** Whether a sound would be heard right now. Browsers want a tap or key press first. */
export function canPlay() {
  return typeof window !== "undefined" && !isMuted() && (!navigator.userActivation || navigator.userActivation.hasBeenActive);
}

/** Play a sound, unless muted or the browser hasn't allowed sound yet. Returns a way to cut it short. */
export function play(name: SoundName): () => void {
  let stop = () => {};
  if (!canPlay()) return stop;
  let cancelled = false;
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    const go = () => {
      if (!cancelled) stop = perform(ctx, SOUNDS[name]);
    };
    if (ctx.state === "running") go();
    else void ctx.resume().then(go);
  } catch {
    // No audio device. The app works the same without it.
  }
  return () => {
    cancelled = true;
    stop();
  };
}
