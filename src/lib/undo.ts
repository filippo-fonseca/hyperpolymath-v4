import { same } from "./same";

// Undo and redo, read from the activity log. Nothing else is stored: what you
// did is in the log, and so is every undo, which makes a redo the undo of an
// undo. That way the two arrows still work after a reload or on another device.

/** How the log names what an undo did. */
const UNDID = "Reverted: ";
const REDID = "Redid: ";
const LOOSE = /^(?:Reverted: |Redid: )+/;

/** The name of a change, without what was done to it since. */
export const nameOf = (summary: string) => summary.replace(LOOSE, "");

/** The log line for taking back `summary`: undoing an undo is a redo. */
export function revertSummary(tool: string, summary: string): string {
  const name = nameOf(summary);
  return tool === "revert_action" && kindOf(tool, summary) === "undo" ? REDID + name : UNDID + name;
}

/** An even number of reverts puts a change back, an odd number takes it away. */
function kindOf(tool: string, summary: string): "do" | "undo" | "redo" {
  if (tool !== "revert_action") return "do";
  const words = summary.match(LOOSE)?.[0] ?? UNDID;
  if (words.startsWith(REDID)) return "redo";
  return (words.length / UNDID.length) % 2 === 1 ? "undo" : "redo";
}

type Line = {
  id: string;
  actor_kind: string;
  tool: string;
  entity_type: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  summary: string;
  created_at: string;
  reverted_at: string | null;
  reverted_by: string | null;
};

/** One press worth of changes, oldest first. `key` names the press that made them. */
type Step<T> = { key: string; lines: T[] };

/** Rows one click saves arrive within moments of each other. */
const TOGETHER_MS = 5_000;
const fields = (v: unknown) => (v ?? {}) as Record<string, unknown>;

/** Columns whose value differs between two snapshots, leaving out when it was saved. */
export function changedKeys(before: unknown, after: unknown): string[] {
  const a = fields(after);
  return Object.entries(fields(before))
    .filter(([k, v]) => k !== "updated_at" && !same(v, a[k]))
    .map(([k]) => k);
}

/** Whether one click made both lines, so that one undo should take both back. */
function together(prev: Line, next: Line): boolean {
  if (Date.parse(next.created_at) - Date.parse(prev.created_at) > TOGETHER_MS) return false;
  // A thought or suggestion turned into something: the new thing comes first.
  const made = fields(next.after);
  if (next.tool === "convert_capture_to_task") return made.converted_task_id === prev.entity_id;
  if (next.tool === "accept_suggestion") return made.result_id === prev.entity_id;
  // A copied project comes before its tasks.
  if (next.tool === "create_tasks" && prev.tool === "copy_project") return true;
  if (prev.tool !== next.tool || prev.entity_id === next.entity_id) return false;
  if (next.tool === "acknowledge_reminder" || next.tool === "create_tasks" || next.tool === "reschedule_tasks") return true;
  const moved = (l: Line) => changedKeys(l.before, l.after).join() === "position";
  return next.tool === "update_area" && moved(prev) && moved(next);
}

/** What undo and redo would take back next, last in the list first. */
export function historyOf<T extends Line>(newestFirst: T[], skip: string[] = []): { undo: Step<T>[]; redo: Step<T>[] } {
  let undo: Step<T>[] = [];
  let redo: Step<T>[] = [];
  const targets = new Map(newestFirst.filter((l) => l.reverted_by).map((l) => [l.reverted_by!, l.id]));
  const add = (to: Step<T>[], key: string, line: T) => {
    const top = to.at(-1);
    if (top?.key === key) top.lines.push(line);
    else to.push({ key, lines: [line] });
  };

  for (const line of [...newestFirst].reverse()) {
    // Only what you did yourself. An agent's changes have their own Undo in its window.
    if (line.actor_kind !== "user" || !line.entity_id || line.entity_type === "message") continue;
    const kind = kindOf(line.tool, line.summary);
    if (kind === "do") {
      const prev = undo.at(-1)?.lines.at(-1);
      add(undo, prev && together(prev, line) ? undo.at(-1)!.key : line.id, line);
      redo = [];
      continue;
    }
    const target = targets.get(line.id);
    const from = (kind === "undo" ? undo : redo).find((s) => s.lines.some((l) => l.id === target));
    add(kind === "undo" ? redo : undo, from?.key ?? line.id, line);
  }

  // What was taken back since is no longer there to take back.
  const left = (steps: Step<T>[]) =>
    steps.map((s) => ({ ...s, lines: s.lines.filter((l) => !l.reverted_at && !skip.includes(l.id)) })).filter((s) => s.lines.length);
  undo = left(undo);
  redo = left(redo);
  return { undo, redo };
}
