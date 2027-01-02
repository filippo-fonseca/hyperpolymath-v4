// Which projects show as a board, kept in this browser.

const KEY = "hyperpolymath-boards";

// Their ids, as "a,b". A string, so React can tell when it changes.
let boards: string | null = null;
const listeners = new Set<() => void>();

export function watchBoards(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function boardIds(): string {
  if (boards === null) {
    try {
      boards = localStorage.getItem(KEY) ?? "";
    } catch {
      boards = "";
    }
  }
  return boards;
}

export function showBoard(id: string, on: boolean) {
  const rest = boardIds().split(",").filter((b) => b && b !== id);
  boards = (on ? [...rest, id] : rest).join();
  try {
    localStorage.setItem(KEY, boards);
  } catch {
    // Private windows may refuse storage. Then it lasts until the page closes.
  }
  listeners.forEach((l) => l());
}
