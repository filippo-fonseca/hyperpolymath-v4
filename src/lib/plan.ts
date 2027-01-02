import type { Task } from "./dashboard-types";
import { addDays, localDate } from "./time";

// Looking ahead at a day and back at a week. The page and the agent's tools
// both read from here, so they say the same thing.

type T = Pick<Task, "id" | "title" | "status" | "priority" | "due_date" | "due_time" | "project_id" | "completed_at" | "created_at" | "updated_at">;
type P = { id: string; name: string; status: string; archived_at: string | null; created_at: string; updated_at: string };

const SOON = 7;
const PICKS = 5;
const QUIET = 14;

/** What is worth pulling into today: begun, then due this week, then important. */
export function picksFor<X extends T>(open: X[], today: string): X[] {
  const soon = addDays(today, SOON);
  const score = (t: X) => (t.status === "doing" ? 8 : 0) + (t.due_date && t.due_date <= soon ? 4 : 0) + t.priority;
  return open
    .filter((t) => !t.due_date || t.due_date > today)
    .filter((t) => score(t) > 0)
    .sort((a, b) => score(b) - score(a) || (a.due_date ?? "9").localeCompare(b.due_date ?? "9") || a.created_at.localeCompare(b.created_at))
    .slice(0, PICKS);
}

/** The last seven days and the next seven: what got done, what slipped, what is coming, what went quiet. */
export function weekOf<X extends T, Y extends P>({ open, done, projects }: { open: X[]; done: X[]; projects: Y[] }, today: string, tz: string) {
  const from = addDays(today, -6);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: addDays(from, i), done: [] as X[] }));
  const byDate = new Map(days.map((d) => [d.date, d.done]));
  for (const t of done) if (t.completed_at) byDate.get(localDate(new Date(t.completed_at), tz))?.push(t);

  const byDue = (a: X, b: X) => (a.due_date ?? "").localeCompare(b.due_date ?? "") || (a.due_time ?? "99").localeCompare(b.due_time ?? "99") || b.priority - a.priority;
  const until = addDays(today, 7);

  const touched = new Map<string, string>();
  for (const t of [...open, ...done]) if (t.project_id && t.updated_at > (touched.get(t.project_id) ?? "")) touched.set(t.project_id, t.updated_at);
  const edge = addDays(today, -QUIET);
  const last = (p: Y) => localDate(new Date([p.updated_at, touched.get(p.id) ?? ""].sort().at(-1)!), tz);

  return {
    from,
    to: today,
    days,
    late: open.filter((t) => t.due_date && t.due_date < today).sort(byDue),
    ahead: open.filter((t) => t.due_date && t.due_date >= today && t.due_date <= until).sort(byDue),
    quiet: projects.filter((p) => p.status === "active" && !p.archived_at && last(p) <= edge).map((p) => ({ project: p, since: last(p) })),
  };
}
