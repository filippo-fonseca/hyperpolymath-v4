// When you were last here, kept in this browser, so the home page can say what
// changed while you were away.

const KEY = "hyperpolymath-last-here";
const AWAY_MS = 30 * 60_000;
const BEAT_MS = 30_000;

let since: string | null = null;
let started = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Notes that you're here. Coming back after half an hour starts a new "away" note. */
function beat() {
  if (document.visibilityState !== "visible") return;
  try {
    const last = localStorage.getItem(KEY);
    const now = Date.now();
    if (last && now - Date.parse(last) > AWAY_MS) {
      since = last;
      tell();
    }
    localStorage.setItem(KEY, new Date(now).toISOString());
  } catch {
    // Private windows may refuse storage. Then there is no note.
  }
}

export function watchAway(cb: () => void) {
  listeners.add(cb);
  if (!started) {
    started = true;
    beat();
    window.setInterval(beat, BEAT_MS);
    document.addEventListener("visibilitychange", beat);
  }
  return () => void listeners.delete(cb);
}

/** The moment you left, or null when there is nothing to say. */
export const awaySince = () => since;

export function clearAway() {
  since = null;
  tell();
}
