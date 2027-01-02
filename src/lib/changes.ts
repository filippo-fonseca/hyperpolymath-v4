import type { ActionRow, AreaWithProjects, AreasData, Capture, DashboardData, Habit, Person, ProjectWithCounts, ReminderRow, RoutineRow, Task } from "./dashboard-types";
import { withoutReminders } from "./due";
import type { Recurrence } from "./recurrence";
import { firstFire, type Schedule } from "./schedule";
import { addDays, mondayOf, weekdayOf } from "./time";
import { changedKeys, revertSummary } from "./undo";

// What a change of yours looks like before the server has saved it. Each one
// is laid over the saved data and goes away when the saved data catches up, or
// when the save fails.

/** A change shown right away, before the server confirms it. */
export type Op =
  | { type: "done" | "drop"; id: string }
  | { type: "reopen"; id: string; status?: "todo" | "doing" }
  | { type: "edit-tasks"; ids: string[]; patch: Partial<Task> }
  | { type: "edit"; id: string; patch: Partial<Task> }
  | { type: "habit"; id: string; date: string; progress: number }
  | { type: "drop-capture"; id: string }
  | { type: "capture-to-task"; id: string; task: Task }
  | { type: "drop-suggestion"; id: string }
  | { type: "drop-reminders"; ids: string[] }
  | { type: "add-tasks"; tasks: Task[] }
  | { type: "add-capture"; capture: Capture }
  | { type: "add-line"; line: ActionRow }
  | { type: "add-area"; area: AreaWithProjects }
  | { type: "add-project"; project: ProjectWithCounts; tasks?: Task[] }
  | { type: "add-person"; person: Person }
  | { type: "add-habit"; habit: Habit }
  | { type: "add-reminder"; reminder: ReminderRow }
  | { type: "edit-capture"; id: string; patch: Partial<Capture> }
  | { type: "seen"; id: string }
  | { type: "edit-reminder"; id: string; patch: Partial<ReminderRow> }
  | { type: "edit-routine"; id: string; patch: Partial<RoutineRow> }
  | { type: "edit-habit"; id: string; patch: Partial<Habit> }
  | { type: "edit-person"; id: string; patch: Partial<Person> }
  | { type: "drop-item"; list: "habits" | "people" | "refs"; id: string }
  | { type: "edit-area"; id: string; patch: Partial<AreaWithProjects> }
  | { type: "drop-area"; id: string }
  | { type: "order-areas"; ids: string[] }
  | { type: "edit-project"; id: string; patch: Partial<ProjectWithCounts> }
  | { type: "drop-project"; id: string }
  /** Undo a line of the log (or redo, when that line is an undo). */
  | { type: "revert"; lines: ActionRow[] };

const patched = <T extends { id: string }>(rows: T[], { id, patch }: { id: string; patch: Partial<T> }): T[] => rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
const without = <T extends { id: string }>(rows: T[], id: string): T[] => rows.filter((r) => r.id !== id);

const projectsOf = (a: AreasData): ProjectWithCounts[] => [...a.areas.flatMap((x) => x.projects), ...a.unsorted];
/** Put each project in its area, or with the unsorted ones when that area is gone. */
function sorted(areas: AreaWithProjects[], projects: ProjectWithCounts[]): AreasData {
  const known = new Set(areas.map((a) => a.id));
  return {
    areas: areas.map((a) => ({ ...a, projects: projects.filter((p) => p.area_id === a.id) })),
    unsorted: projects.filter((p) => !p.area_id || !known.has(p.area_id)),
  };
}

export function reduce(d: DashboardData, op: Op): DashboardData {
  switch (op.type) {
    case "done": {
      const t = d.openTasks.find((x) => x.id === op.id);
      if (!t) return d;
      return {
        ...d,
        openTasks: d.openTasks.filter((x) => x.id !== op.id),
        doneTasks: [{ ...t, status: "done", completed_at: d.nowIso }, ...d.doneTasks],
        doneCount: d.doneCount + 1,
        reminders: withoutReminders(d.reminders, { taskId: op.id }),
      };
    }
    case "reopen": {
      const t = d.doneTasks.find((x) => x.id === op.id);
      if (!t) return d;
      return {
        ...d,
        doneTasks: d.doneTasks.filter((x) => x.id !== op.id),
        openTasks: [...d.openTasks, { ...t, status: op.status ?? "todo", completed_at: null }],
        doneCount: Math.max(0, d.doneCount - 1),
      };
    }
    case "drop":
      return { ...d, openTasks: d.openTasks.filter((t) => t.id !== op.id), doneTasks: d.doneTasks.filter((t) => t.id !== op.id) };
    case "edit": {
      const patch = (t: Task) => (t.id === op.id ? { ...t, ...op.patch } : t);
      return { ...d, openTasks: d.openTasks.map(patch), doneTasks: d.doneTasks.map(patch) };
    }
    case "edit-tasks":
      return { ...d, openTasks: d.openTasks.map((t) => (op.ids.includes(t.id) ? { ...t, ...op.patch } : t)) };
    case "habit":
      return {
        ...d,
        habits: d.habits.map((h) =>
          h.id !== op.id
            ? h
            : {
                ...h,
                today_progress: op.date === d.today ? op.progress : h.today_progress,
                week: h.week.map((w) => (w.date === op.date ? { ...w, progress: op.progress } : w)),
              },
        ),
      };
    case "drop-capture":
      return { ...d, captures: d.captures.filter((c) => c.id !== op.id), resurfaced: d.resurfaced.filter((c) => c.id !== op.id) };
    case "capture-to-task":
      return reduce(reduce(d, { type: "drop-capture", id: op.id }), { type: "add-tasks", tasks: [op.task] });
    case "drop-reminders":
      return { ...d, reminders: withoutReminders(d.reminders, { ids: op.ids }) };
    case "drop-suggestion":
      return { ...d, suggestions: d.suggestions.filter((s) => s.id !== op.id) };
    case "add-tasks":
      return { ...d, openTasks: [...d.openTasks, ...op.tasks] };
    case "add-capture":
      return { ...d, captures: [op.capture, ...d.captures] };
    case "add-line":
      return { ...d, actions: [op.line, ...d.actions] };
    case "add-area":
      return { ...d, areas: { ...d.areas, areas: [...d.areas.areas, op.area] } };
    case "add-project":
      return { ...d, openTasks: [...d.openTasks, ...(op.tasks ?? [])], areas: sorted(d.areas.areas, [...projectsOf(d.areas), op.project]) };
    case "add-person":
      return { ...d, people: [...d.people, op.person] };
    case "add-habit":
      return { ...d, habits: [...d.habits, op.habit] };
    case "add-reminder":
      return { ...d, reminders: [...d.reminders, op.reminder].sort((a, b) => (a.next_fire_at ?? "9").localeCompare(b.next_fire_at ?? "9")) };
    case "edit-capture":
      return { ...d, captures: patched(d.captures, op), resurfaced: patched(d.resurfaced, op) };
    case "seen":
      return { ...d, captures: patched(d.captures, { id: op.id, patch: { resurfaced_at: null } }), resurfaced: without(d.resurfaced, op.id) };
    case "edit-reminder":
      return { ...d, reminders: patched(d.reminders, op) };
    case "edit-routine":
      return { ...d, routines: patched(d.routines, op) };
    case "edit-habit":
      return { ...d, habits: patched(d.habits, op) };
    case "edit-person":
      return { ...d, people: patched(d.people, op) };
    case "drop-item":
      return { ...d, [op.list]: without(d[op.list] as { id: string }[], op.id) };
    case "edit-area":
      return { ...d, areas: { ...d.areas, areas: patched(d.areas.areas, op) } };
    case "drop-area":
      // Its projects and tasks stay, unfiled.
      return { ...d, areas: sorted(without(d.areas.areas, op.id), projectsOf(d.areas)) };
    case "order-areas": {
      const at = (id: string) => (op.ids.includes(id) ? op.ids.indexOf(id) : op.ids.length);
      return { ...d, areas: { ...d.areas, areas: [...d.areas.areas].sort((a, b) => at(a.id) - at(b.id)) } };
    }
    case "edit-project": {
      const projects = patched(projectsOf(d.areas), op);
      if (op.patch.position !== undefined) projects.sort((a, b) => a.position - b.position);
      return { ...d, areas: sorted(d.areas.areas, projects) };
    }
    case "drop-project": {
      const gone = projectsOf(d.areas).find((p) => p.id === op.id);
      // Its tasks and thoughts stay in the area.
      const freed = <T extends { project_id: string | null; area_id: string | null }>(rows: T[]) =>
        rows.map((r) => (r.project_id === op.id ? { ...r, project_id: null, area_id: gone?.area_id ?? null } : r));
      return {
        ...d,
        areas: sorted(d.areas.areas, without(projectsOf(d.areas), op.id)),
        openTasks: freed(d.openTasks),
        doneTasks: freed(d.doneTasks),
        captures: freed(d.captures),
      };
    }
    case "revert":
      return op.lines.reduce(revert, d);
  }
}

/** Take back one line of the log: what it changed, and the line itself. */
function revert(d: DashboardData, line: ActionRow): DashboardData {
  const undo: ActionRow = { ...draftLine(d.userId, revertSummary(line.tool, line.summary)), tool: "revert_action", entity_type: line.entity_type, entity_id: line.entity_id, before: line.after, after: line.before };
  const back = putBack(d, line);
  return { ...back, actions: [undo, ...patched(back.actions, { id: line.id, patch: { reverted_at: d.nowIso, reverted_by: undo.id } })] };
}

type Saved = Record<string, unknown> & { id: string };
/** Gone from the page: deleted, or never there. */
const isGone = (row: Saved | null) => !row || !!row.deleted_at;

/**
 * The page with one item as it was before a line of the log. The log keeps
 * plain rows, so counts and the like come from what is on the page, or start
 * at zero until the saved data arrives.
 */
function putBack(d: DashboardData, line: ActionRow): DashboardData {
  const id = line.entity_id;
  if (!id) return d;
  const before = line.before as Saved | null;
  const after = line.after as Saved | null;
  const patch = Object.fromEntries(changedKeys(before, after).map((k) => [k, before![k]]));
  /** The row to show: what is on the page with the old values, or the old row. */
  const was = <T extends { id: string }>(now: T | undefined, extra: object = {}) => ({ ...(now ?? { ...before, ...extra }), ...patch }) as unknown as T;
  const put = <T extends { id: string }>(rows: T[], keep: boolean, row: () => T): T[] =>
    !keep ? without(rows, id) : rows.some((r) => r.id === id) ? rows.map((r) => (r.id === id ? row() : r)) : [...rows, row()];
  const find = <T extends { id: string }>(rows: T[]) => rows.find((r) => r.id === id);

  switch (line.entity_type) {
    case "task": {
      const wasDone = find(d.doneTasks);
      const row = was<Task>(find(d.openTasks) ?? wasDone);
      const open = !isGone(before) && row.status !== "done";
      const done = !isGone(before) && row.status === "done";
      return {
        ...d,
        openTasks: put(d.openTasks, open, () => row),
        doneTasks: done && !wasDone ? [row, ...d.doneTasks] : put(d.doneTasks, done, () => row),
        doneCount: Math.max(0, d.doneCount + Number(done) - Number(!!wasDone)),
      };
    }
    case "capture": {
      const row = was<Capture>(find(d.captures) ?? find(d.resurfaced), { comment_count: 0 });
      const shown = !isGone(before) && !row.archived_at;
      const captures = put(d.captures, shown, () => row).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return { ...d, captures, resurfaced: put(d.resurfaced, shown && !!row.resurfaced_at, () => row) };
    }
    case "reminder": {
      const task = d.openTasks.find((t) => t.id === before?.task_id);
      const row = was<ReminderRow>(find(d.reminders), { task: task ? { id: task.id, title: task.title, status: task.status } : null });
      return { ...d, reminders: put(d.reminders, !isGone(before) && !!before?.active, () => row).sort((a, b) => (a.next_fire_at ?? "9").localeCompare(b.next_fire_at ?? "9")) };
    }
    case "habit": {
      const fresh = before && newHabit(d.userId, { name: String(before.name), days_of_week: before.days_of_week as number[], area: before.area_id as string | null }, d.today);
      return { ...d, habits: put(d.habits, !isGone(before) && !before?.archived_at, () => was<Habit>(find(d.habits), { ...fresh, ...before })) };
    }
    case "habit_log": {
      const log = (before ?? after) as unknown as { habit_id: string; date: string };
      return reduce(d, { type: "habit", id: log.habit_id, date: log.date, progress: Number(before?.progress ?? 0) });
    }
    case "person":
      return { ...d, people: put(d.people, !isGone(before), () => was(find(d.people))) };
    case "ref":
      return { ...d, refs: put(d.refs, !isGone(before), () => was(find(d.refs))) };
    case "area": {
      const row = () => was<AreaWithProjects>(find(d.areas.areas), { loose_open_tasks: 0, projects: [] });
      const areas = put(d.areas.areas, !isGone(before), row).sort((a, b) => a.position - b.position);
      return { ...d, areas: sorted(areas, projectsOf(d.areas)) };
    }
    case "project": {
      if (isGone(before)) return reduce(d, { type: "drop-project", id });
      const projects = projectsOf(d.areas);
      const next = put(projects, true, () => was(find(projects), { open_tasks: 0, done_tasks: 0 })).sort((a, b) => a.position - b.position);
      return { ...d, areas: sorted(d.areas.areas, next) };
    }
    case "profile":
      return { ...d, profile: { ...d.profile, ...patch } };
    default:
      return d;
  }
}

// Drafts: things you just added, shown until the saved ones arrive.

const DRAFT = "draft-";
let drafts = 0;
const draftId = () => `${DRAFT}${++drafts}`;
/** Not saved yet, so there is nothing to open, finish or link to. */
export const isDraft = (item: { id: string }) => item.id.startsWith(DRAFT);

type Where = { project?: string | null; area?: string | null };
/** A project brings its own area, so only one of the two is set. */
const filed = ({ project, area }: Where) => ({ project_id: project || null, area_id: project ? null : area || null });

export function draftTask(
  userId: string,
  t: Where & { title: string; notes?: string | null; due_date?: string | null; due_time?: string | null; priority?: number; recurrence?: Recurrence | null },
  now = new Date(),
): Task {
  const at = now.toISOString();
  return {
    id: draftId(),
    user_id: userId,
    title: t.title.trim(),
    notes: t.notes ?? null,
    ...filed(t),
    due_date: t.due_date ?? null,
    due_time: t.due_time ?? null,
    priority: t.priority ?? 0,
    status: "todo",
    position: -now.getTime(),
    recurrence: t.recurrence ?? null,
    created_by: "you",
    created_at: at,
    updated_at: at,
    completed_at: null,
    deleted_at: null,
  };
}

export function draftCapture(userId: string, content: string, where: Where = {}, now = new Date()): Capture {
  const at = now.toISOString();
  return {
    id: draftId(),
    user_id: userId,
    content: content.trim(),
    urls: [],
    source: "you",
    ...filed(where),
    converted_task_id: null,
    resurface_at: null,
    resurface_next_at: null,
    resurface_schedule: null,
    resurfaced_at: null,
    archived_at: null,
    deleted_at: null,
    created_at: at,
    updated_at: at,
    comment_count: 0,
  };
}

/** A line of yours in the agent window. */
export function draftLine(userId: string, text: string, now = new Date()): ActionRow {
  return {
    id: draftId(),
    user_id: userId,
    actor_kind: "user",
    bot_id: null,
    bot: null,
    tool: "message",
    entity_type: "message",
    entity_id: null,
    before: null,
    after: null,
    summary: text,
    created_at: now.toISOString(),
    reverted_at: null,
    reverted_by: null,
  };
}

// These get their real id here, and the save uses it. Their page can open
// right away, and anything done to them next waits its turn behind the save.

const fresh = (userId: string, now: Date) => ({ id: crypto.randomUUID(), user_id: userId, created_at: now.toISOString(), updated_at: now.toISOString() });

export function newArea(userId: string, name: string, now = new Date()): AreaWithProjects {
  return { ...fresh(userId, now), name, emoji: null, color: null, icon: null, position: now.getTime(), archived_at: null, deleted_at: null, loose_open_tasks: 0, projects: [] };
}

export function newProject(userId: string, name: string, area: string | null, now = new Date()): ProjectWithCounts {
  return {
    ...fresh(userId, now),
    name,
    area_id: area,
    description: null,
    emoji: null,
    status: "active",
    start_date: null,
    end_date: null,
    is_class: false,
    course_code: null,
    term: null,
    position: now.getTime(),
    archived_at: null,
    deleted_at: null,
    open_tasks: 0,
    done_tasks: 0,
  };
}

export function newPerson(userId: string, name: string, now = new Date()): Person {
  return { ...fresh(userId, now), name, aliases: [], email: null, notes: null, created_by: "you", archived_at: null, deleted_at: null };
}

export function newHabit(userId: string, h: { name: string; days_of_week: number[]; area: string | null }, today: string, now = new Date()): Habit {
  const on = (date: string) => h.days_of_week.includes(weekdayOf(date));
  const monday = mondayOf(today);
  return {
    ...fresh(userId, now),
    name: h.name,
    days_of_week: h.days_of_week,
    area_id: h.area,
    icon: null,
    position: now.getTime(),
    archived_at: null,
    scheduled_today: on(today),
    today_progress: 0,
    streak: 0,
    week: Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((date) => ({ date, progress: 0, scheduled: on(date) })),
  };
}

/** When a schedule next goes off, or null for one the server will refuse. */
export const nextFireAt = (schedule: Schedule, tz: string, now = new Date()) => firstFire(schedule, now, tz)?.toISOString() ?? null;

export function newReminder(
  userId: string,
  r: { task: Task | null; message: string | null; schedule: Schedule; until?: string; until_date?: string | null },
  tz: string,
  now = new Date(),
): ReminderRow {
  return {
    ...fresh(userId, now),
    task_id: r.task?.id ?? null,
    task: r.task && { id: r.task.id, title: r.task.title, status: r.task.status },
    message: r.message,
    schedule: r.schedule,
    until_kind: r.until ?? (r.task ? "done" : "once"),
    until_date: r.until_date ?? null,
    remaining_count: null,
    next_fire_at: nextFireAt(r.schedule, tz, now),
    active: true,
    fire_count: 0,
    last_error: null,
    last_fired_at: null,
    created_by: "you",
  };
}
