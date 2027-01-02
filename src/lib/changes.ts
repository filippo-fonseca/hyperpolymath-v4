import type { ActionRow, AreaWithProjects, AreasData, Capture, DashboardData, Habit, Person, ProjectWithCounts, ReminderRow, Task } from "./dashboard-types";
import { withoutReminders } from "./due";

// What a change of yours looks like before the server has saved it. Each one
// is laid over the saved data and goes away when the saved data catches up, or
// when the save fails.

/** A change shown right away, before the server confirms it. */
export type Op =
  | { type: "done" | "reopen" | "drop"; id: string }
  | { type: "edit"; id: string; patch: Partial<Task> }
  | { type: "habit"; id: string; date: string; progress: number }
  | { type: "drop-capture"; id: string }
  | { type: "drop-suggestion"; id: string }
  | { type: "drop-reminders"; ids: string[] }
  | { type: "add-task"; task: Task }
  | { type: "add-capture"; capture: Capture }
  | { type: "add-line"; line: ActionRow }
  | { type: "edit-capture"; id: string; patch: Partial<Capture> }
  | { type: "seen"; id: string }
  | { type: "edit-reminder"; id: string; patch: Partial<ReminderRow> }
  | { type: "edit-habit"; id: string; patch: Partial<Habit> }
  | { type: "edit-person"; id: string; patch: Partial<Person> }
  | { type: "drop-item"; list: "habits" | "people" | "refs"; id: string }
  | { type: "edit-area"; id: string; patch: Partial<AreaWithProjects> }
  | { type: "drop-area"; id: string }
  | { type: "order-areas"; ids: string[] }
  | { type: "edit-project"; id: string; patch: Partial<ProjectWithCounts> }
  | { type: "drop-project"; id: string }
  | { type: "undone"; id: string };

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
        openTasks: [...d.openTasks, { ...t, status: "todo", completed_at: null }],
        doneCount: Math.max(0, d.doneCount - 1),
      };
    }
    case "drop":
      return { ...d, openTasks: d.openTasks.filter((t) => t.id !== op.id), doneTasks: d.doneTasks.filter((t) => t.id !== op.id) };
    case "edit": {
      const patch = (t: Task) => (t.id === op.id ? { ...t, ...op.patch } : t);
      return { ...d, openTasks: d.openTasks.map(patch), doneTasks: d.doneTasks.map(patch) };
    }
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
    case "drop-reminders":
      return { ...d, reminders: withoutReminders(d.reminders, { ids: op.ids }) };
    case "drop-suggestion":
      return { ...d, suggestions: d.suggestions.filter((s) => s.id !== op.id) };
    case "add-task":
      return { ...d, openTasks: [...d.openTasks, op.task] };
    case "add-capture":
      return { ...d, captures: [op.capture, ...d.captures] };
    case "add-line":
      return { ...d, actions: [op.line, ...d.actions] };
    case "edit-capture":
      return { ...d, captures: patched(d.captures, op), resurfaced: patched(d.resurfaced, op) };
    case "seen":
      return { ...d, captures: patched(d.captures, { id: op.id, patch: { resurfaced_at: null } }), resurfaced: without(d.resurfaced, op.id) };
    case "edit-reminder":
      return { ...d, reminders: patched(d.reminders, op) };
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
    case "edit-project":
      return { ...d, areas: sorted(d.areas.areas, patched(projectsOf(d.areas), op)) };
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
    case "undone":
      return { ...d, actions: patched(d.actions, { id: op.id, patch: { reverted_at: d.nowIso } }) };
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
  t: Where & { title: string; notes?: string | null; due_date?: string | null; due_time?: string | null; priority?: number },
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
    recurrence: null,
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
