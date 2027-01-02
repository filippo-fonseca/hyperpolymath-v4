import "server-only";
import { AppError, asJson, must, type Ctx, type Row, type Update, escapeLike } from "./ctx";
import { logAction } from "./log";
import { createProject, filingFor, findArea, getProject, projectIdFor, projectIdsIn, type ProjectInput } from "./projects";
import { freshSteps } from "@/lib/steps";
import { latestOccurrence, nextOccurrence, recurrenceSchema, type Recurrence } from "@/lib/recurrence";
import { addDays, localDate } from "@/lib/time";

export type Task = Row<"tasks">;

export type TaskInput = {
  title?: string;
  notes?: string | null;
  status?: "todo" | "doing" | "done";
  priority?: number;
  /** Project name or id; null clears. A project brings its own area. */
  project?: string | null;
  /** Area name or id, to sit straight in an area without a project; null clears. */
  area?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: Recurrence | null;
  /** Order among tasks with the same date and priority. Higher shows first. */
  position?: number;
};

export type TaskScope = "today" | "overdue" | "upcoming" | "inbox" | "open" | "done" | "all";

export async function getTask(ctx: Ctx, id: string): Promise<Task> {
  return must(
    await ctx.db.from("tasks").select().eq("id", id).eq("user_id", ctx.userId).is("deleted_at", null).maybeSingle(),
    `task ${id}`,
  );
}

export async function listTasks(
  ctx: Ctx,
  opts: { scope?: TaskScope; project?: string; area?: string; query?: string; limit?: number } = {},
): Promise<Task[]> {
  const today = localDate(ctx.now, ctx.tz);
  let q = ctx.db.from("tasks").select().eq("user_id", ctx.userId).is("deleted_at", null);
  switch (opts.scope ?? "open") {
    case "today":
      q = q.neq("status", "done").lte("due_date", today);
      break;
    case "overdue":
      q = q.neq("status", "done").lt("due_date", today);
      break;
    case "upcoming":
      q = q.neq("status", "done").gt("due_date", today).lte("due_date", addDays(today, 14));
      break;
    case "inbox":
      q = q.neq("status", "done").is("due_date", null);
      break;
    case "open":
      q = q.neq("status", "done");
      break;
    case "done":
      q = q.eq("status", "done");
      break;
  }
  if (opts.project) q = q.eq("project_id", (await projectIdFor(ctx, opts.project))!);
  if (opts.area) {
    const area = await findArea(ctx, opts.area);
    const inside = await projectIdsIn(ctx, area.id);
    q = inside.length ? q.or(`area_id.eq.${area.id},project_id.in.(${inside.join(",")})`) : q.eq("area_id", area.id);
  }
  if (opts.query) q = q.ilike("title", `%${escapeLike(opts.query)}%`);
  const order = opts.scope === "done" ? "completed_at" : "due_date";
  q = q
    .order(order, { ascending: opts.scope !== "done", nullsFirst: false })
    .order("priority", { ascending: false })
    .order("position", { ascending: false })
    .limit(Math.min(opts.limit ?? 100, 500));
  return must(await q, "list tasks");
}

function clean(input: TaskInput): Update<"tasks"> {
  const out: Update<"tasks"> = {};
  if (input.title !== undefined) {
    const t = input.title.trim();
    if (!t) throw new AppError("Task title can't be empty.");
    out.title = t;
  }
  if (input.notes !== undefined) out.notes = input.notes;
  if (input.status !== undefined) out.status = input.status;
  if (input.priority !== undefined) out.priority = Math.max(0, Math.min(3, Math.round(input.priority)));
  if (input.due_date !== undefined) out.due_date = input.due_date;
  if (input.due_time !== undefined) out.due_time = input.due_time;
  if (input.position !== undefined) out.position = input.position;
  if (input.recurrence !== undefined) {
    const rule = input.recurrence ? recurrenceSchema.parse(input.recurrence) : null;
    // Monthly rules remember their day so Jan 31 -> Feb 28 -> Mar 31, not Mar 28.
    if (rule?.freq === "monthly" && !rule.month_day && input.due_date) rule.month_day = Number(input.due_date.slice(8, 10));
    out.recurrence = rule ? asJson(rule) : null;
  }
  return out;
}

/**
 * `by` credits someone other than the actor (an accepted bot suggestion keeps
 * the bot's name). `tool` marks tasks added as one list, which undo as one.
 */
export async function createTask(ctx: Ctx, input: TaskInput & { title: string }, opts: { by?: string; tool?: "create_tasks" } = {}): Promise<Task> {
  const values = clean(input);
  Object.assign(values, await filingFor(ctx, input));
  const task = must(
    await ctx.db
      .from("tasks")
      .insert({
        ...values,
        title: values.title!,
        user_id: ctx.userId,
        created_by: opts.by ?? ctx.actor.name,
        // Counts down, so new tasks start at the bottom. Finer than a millisecond,
        // so a list made in one go has room to be reordered.
        position: values.position ?? -(performance.timeOrigin + performance.now()),
        completed_at: values.status === "done" ? ctx.now.toISOString() : null,
      })
      .select()
      .single(),
    "create task",
  );
  await logAction(ctx, {
    tool: opts.tool ?? "create_task",
    entityType: "task",
    entityId: task.id,
    before: null,
    after: task,
    summary: `Created task "${task.title}"`,
  });
  return task;
}

export async function updateTask(ctx: Ctx, id: string, input: TaskInput, opts: { tool?: string } = {}): Promise<Task> {
  const before = await getTask(ctx, id);
  const values = clean(input);
  Object.assign(values, await filingFor(ctx, input));
  if (values.status === "done" && before.status !== "done") {
    // Apply any other edits first, then complete (which handles recurrence).
    const { status: _done, ...rest } = values;
    void _done;
    if (Object.keys(rest).length) await updateTask(ctx, id, { ...input, status: undefined });
    return completeTask(ctx, id);
  }
  if (values.status && values.status !== "done") values.completed_at = null;
  const after = must(
    await ctx.db.from("tasks").update(values).eq("id", id).select().single(),
    "update task",
  );
  const changed = Object.keys(values).filter((k) => k !== "completed_at");
  await logAction(ctx, {
    tool: opts.tool ?? "update_task",
    entityType: "task",
    entityId: id,
    before,
    after,
    summary: `Updated "${after.title}" (${changed.join(", ")})`,
  });
  return after;
}

/**
 * Mark done. Recurring tasks roll forward to their next occurrence instead
 * and stay open.
 */
export async function completeTask(ctx: Ctx, id: string): Promise<Task> {
  const before = await getTask(ctx, id);
  if (before.status === "done") return before;
  const rule = before.recurrence ? recurrenceSchema.safeParse(before.recurrence) : null;
  let values: Update<"tasks">;
  let summary: string;
  if (rule?.success) {
    const from = before.due_date ?? localDate(ctx.now, ctx.tz);
    let next = nextOccurrence(rule.data, from);
    const today = localDate(ctx.now, ctx.tz);
    // Don't leave a recurring task stuck in the past after a long gap.
    for (let i = 0; next <= today && i < 400; i++) next = nextOccurrence(rule.data, next);
    values = { due_date: next, status: "todo", completed_at: null };
    // Its steps start over with it.
    if (before.notes && freshSteps(before.notes) !== before.notes) values.notes = freshSteps(before.notes);
    summary = `Completed "${before.title}" (next on ${next})`;
  } else {
    values = { status: "done", completed_at: ctx.now.toISOString() };
    summary = `Completed "${before.title}"`;
  }
  const after = must(await ctx.db.from("tasks").update(values).eq("id", id).select().single(), "complete task");
  await logAction(ctx, { tool: "complete_task", entityType: "task", entityId: id, before, after, summary });
  return after;
}

/**
 * Roll missed recurring tasks forward to their latest occurrence on or before
 * today, so a skipped series shows once (due today, or overdue by its most
 * recent date) instead of counting from the first day it was missed.
 */
export async function catchUpRecurring(ctx: Ctx): Promise<Task[]> {
  const today = localDate(ctx.now, ctx.tz);
  const { data, error } = await ctx.db
    .from("tasks")
    .select()
    .eq("user_id", ctx.userId)
    .is("deleted_at", null)
    .neq("status", "done")
    .not("recurrence", "is", null)
    .lt("due_date", today);
  if (error) throw new AppError(`catch up recurring: ${error.message}`);
  const out: Task[] = [];
  for (const before of data ?? []) {
    const rule = recurrenceSchema.safeParse(before.recurrence);
    if (!rule.success || !before.due_date) continue;
    const due = latestOccurrence(rule.data, before.due_date, today);
    if (due === before.due_date) continue;
    // Only if nobody moved it meanwhile.
    const { data: after } = await ctx.db
      .from("tasks")
      .update({ due_date: due })
      .eq("id", before.id)
      .eq("due_date", before.due_date)
      .select()
      .maybeSingle();
    if (!after) continue;
    await logAction(ctx, {
      tool: "catch_up_recurring",
      entityType: "task",
      entityId: before.id,
      before,
      after,
      summary: `Moved "${before.title}" to ${due}, its latest repeat (missed since ${before.due_date})`,
    });
    out.push(after);
  }
  return out;
}

export async function reopenTask(ctx: Ctx, id: string): Promise<Task> {
  return updateTask(ctx, id, { status: "todo" });
}

/**
 * Copy a project: its details, and its tasks all open again with no dates,
 * ready to run once more. Values in `input` win over the original's.
 */
export async function copyProject(ctx: Ctx, idOrName: string, input: ProjectInput = {}, opts: { id?: string } = {}) {
  const { tasks, ...from } = await getProject(ctx, idOrName);
  const copy = await createProject(
    ctx,
    { area: from.area_id, description: from.description, is_class: from.is_class, course_code: from.course_code, term: from.term, ...input, name: input.name ?? `${from.name.slice(0, 110)} copy` },
    { ...opts, tool: "copy_project" },
  );
  // Newest position first is how a list shows.
  const rows = [...tasks].sort((a, b) => b.position - a.position).slice(0, MAX_COPIED);
  for (const t of rows) {
    await createTask(ctx, { title: t.title, notes: freshSteps(t.notes), priority: t.priority, project: copy.id }, { tool: "create_tasks" });
  }
  return { ...copy, tasks_copied: rows.length };
}
const MAX_COPIED = 100;

/**
 * Move several tasks to one date, as with the late ones on the Today page.
 * Each move is its own line in the log, so any one can be reverted.
 */
export async function rescheduleTasks(ctx: Ctx, ids: string[], due_date: string | null): Promise<Task[]> {
  const out: Task[] = [];
  for (const id of [...new Set(ids)].slice(0, 200)) out.push(await updateTask(ctx, id, due_date ? { due_date } : { due_date, due_time: null }, { tool: "reschedule_tasks" }));
  return out;
}

export async function deleteTask(ctx: Ctx, id: string) {
  const before = await getTask(ctx, id);
  const after = must(
    await ctx.db.from("tasks").update({ deleted_at: ctx.now.toISOString() }).eq("id", id).select().single(),
    "delete task",
  );
  await ctx.db.from("reminders").update({ active: false }).eq("task_id", id);
  await logAction(ctx, {
    tool: "delete_task",
    entityType: "task",
    entityId: id,
    before,
    after,
    summary: `Deleted task "${before.title}"`,
  });
  return { deleted: before.title };
}

/** How many tasks were ever finished, for the counter on the home page. */
export async function countDone(ctx: Ctx): Promise<number> {
  const { count } = await ctx.db
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", ctx.userId)
    .eq("status", "done")
    .is("deleted_at", null);
  return count ?? 0;
}
