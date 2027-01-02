import "server-only";
import { AppError, must, type Ctx, type Row } from "./ctx";
import { logAction } from "./log";
import { listAreas } from "./projects";
import { listTasks } from "./tasks";
import { listEvents } from "./google/calendar";
import { shortDate } from "@/lib/format";
import { picksFor, weekOf } from "@/lib/plan";
import { addDays, isLocalDate, localDate, zonedToUtc } from "@/lib/time";

// A page for each day: what was finished, thought and planned, plus a note.

export type DayNote = Row<"day_notes">;

const day = (ctx: Ctx, date?: string) => {
  const d = date ?? localDate(ctx.now, ctx.tz);
  if (!isLocalDate(d)) throw new AppError("Dates look like 2027-01-31.");
  return d;
};

export async function listDayNotes(ctx: Ctx, limit = 400): Promise<DayNote[]> {
  return must(
    await ctx.db.from("day_notes").select().eq("user_id", ctx.userId).is("deleted_at", null).neq("content", "").order("date", { ascending: false }).limit(limit),
    "day notes",
  );
}

/** Write the note for a day, or add a line to it. Empty text clears it. */
export async function writeDayNote(ctx: Ctx, input: { date?: string; content: string; append?: boolean }): Promise<DayNote> {
  const date = day(ctx, input.date);
  const { data: row } = await ctx.db.from("day_notes").select().eq("user_id", ctx.userId).eq("date", date).maybeSingle();
  const before = row && !row.deleted_at ? row : null;
  const text = input.content.trim();
  const content = input.append && before?.content ? `${before.content}\n${text}` : text;
  if (content.length > 50_000) throw new AppError("That note is too long. Keep it under 50,000 characters.");
  if (before?.content === content) return before;
  const after = must(
    await ctx.db.from("day_notes").upsert({ user_id: ctx.userId, date, content, deleted_at: null }, { onConflict: "user_id,date" }).select().single(),
    "write day note",
  );
  await logAction(ctx, { tool: "write_day_note", entityType: "day_note", entityId: after.id, before, after, summary: `${content ? "Wrote" : "Cleared"} the note for ${shortDate(date)}` });
  return after;
}

/** One day in full, for an agent. */
/** The week behind and the week ahead. Repeating tasks roll on when done, so they don't count as finished. */
export async function getWeek(ctx: Ctx) {
  const today = day(ctx);
  const [open, done, { areas, unsorted }] = await Promise.all([listTasks(ctx, { scope: "open", limit: 500 }), listTasks(ctx, { scope: "done", limit: 200 }), listAreas(ctx)]);
  const projects = [...areas.flatMap((a) => a.projects), ...unsorted];
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const week = weekOf({ open, done, projects }, today, ctx.tz);
  const lean = (t: (typeof open)[number]) => ({ id: t.id, title: t.title, due_date: t.due_date, due_time: t.due_time, project: t.project_id ? names.get(t.project_id) : undefined });
  return {
    from: week.from,
    to: week.to,
    finished: week.days.filter((d) => d.done.length).map((d) => ({ date: d.date, tasks: d.done.map((t) => t.title) })),
    late: week.late.map(lean),
    next_7_days: week.ahead.map(lean),
    quiet_projects: week.quiet.map((q) => ({ id: q.project.id, name: q.project.name, untouched_since: q.since })),
    good_for_today: picksFor(open, today).map(lean),
  };
}

export async function getDay(ctx: Ctx, input?: string) {
  const date = day(ctx, input);
  const from = zonedToUtc(date, "00:00", ctx.tz).toISOString();
  const to = zonedToUtc(addDays(date, 1), "00:00", ctx.tz).toISOString();
  const db = ctx.db;
  const [note, finished, due, captures, events] = await Promise.all([
    db.from("day_notes").select("content").eq("user_id", ctx.userId).eq("date", date).is("deleted_at", null).maybeSingle().then((r) => r.data),
    db.from("tasks").select("id, title").eq("user_id", ctx.userId).is("deleted_at", null).gte("completed_at", from).lt("completed_at", to).order("completed_at").then((r) => must(r, "finished tasks")),
    db.from("tasks").select("id, title, due_time").eq("user_id", ctx.userId).is("deleted_at", null).neq("status", "done").eq("due_date", date).then((r) => must(r, "due tasks")),
    db.from("captures").select("id, content").eq("user_id", ctx.userId).is("deleted_at", null).gte("created_at", from).lt("created_at", to).order("created_at").then((r) => must(r, "captures")),
    listEvents(ctx, { from: date, to: date }).then((l) => l.map((e) => ({ id: e.id, title: e.title, when: e.when }))).catch(() => []),
  ]);
  return { date, note: note?.content || null, events, finished_tasks: finished, open_tasks_due: due, captures };
}
