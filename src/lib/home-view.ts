// What the home page shows, kept in this browser.

const KEY = "hyperpolymath-home";
export const HOME_PARTS = ["projects", "tasks", "finished"] as const;
export type HomePart = (typeof HOME_PARTS)[number];

// The parts that are hidden, as "tasks,finished". A string, so React can tell when it changes.
let hidden: string | null = null;
const listeners = new Set<() => void>();

export function watchHome(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function homeHidden(): string {
  if (hidden === null) {
    try {
      hidden = localStorage.getItem(KEY) ?? "";
    } catch {
      hidden = "";
    }
  }
  return hidden;
}

export function showPart(part: HomePart, on: boolean) {
  hidden = HOME_PARTS.filter((p) => (p === part ? !on : homeHidden().split(",").includes(p))).join();
  try {
    localStorage.setItem(KEY, hidden);
  } catch {
    // Private windows may refuse storage. Then it lasts until the page closes.
  }
  listeners.forEach((l) => l());
}
