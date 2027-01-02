import type { ProjectInput } from "@/server/projects";
import type { TaskInput } from "@/server/tasks";
import { draftTask, type Op } from "./changes";
import type { DashboardData, ProjectWithCounts, Task } from "./dashboard-types";
import { placer } from "./filing";
import { dueLabel, shortDate } from "./format";

// What dropping one thing on another does. Nothing in here touches the page,
// so every rule can be tested on its own. `components/app/drag.tsx` does the
// picking up, and the saving.

export type Item = { type: "task" | "thought" | "project" | "area" | "habit" | "event"; id: string };
/** "none" is the box for things that aren't filed. A day's id is its date, a stage's is a column of a board. */
export type Spot = { type: "area" | "project" | "task" | "day" | "none" | "stage"; id: string };
export const STAGES = { todo: "To do", doing: "Doing", done: "Done" } as const;
export type Stage = keyof typeof STAGES;

export type Save =
  | { do: "task"; id: string; input: TaskInput }
  | { do: "file-thought"; id: string; project: string | null; area: string | null }
  | { do: "thought-to-task"; id: string; due: string }
  | { do: "project"; id: string; input: ProjectInput }
  | { do: "habit"; id: string; area: string }
  /** One new position, or the whole order when two areas share a number. */
  | { do: "area"; id: string; position: number | null; ids: string[] };

export type Move = {
  /** Said next to the pointer before you let go. */
  label: string;
  /** Goes inside the spot, or on one side of it. */
  mark: "in" | "before" | "after";
  op: Op;
  save: Save;
};

/** A move, "stay" when it is already there, or null when this spot doesn't take it. */
export type Plan = Move | "stay" | null;

const NO_DATE = "9999";
const dueKey = (t: Task) => `${t.due_date ?? NO_DATE} ${t.due_time ?? "99"}`;

/** Soonest first, then by importance, then in the order you put them (at first, oldest on top). */
export function byDue(a: Task, b: Task) {
  return dueKey(a).localeCompare(dueKey(b)) || b.priority - a.priority || b.position - a.position || a.created_at.localeCompare(b.created_at);
}

/** "today", "Fri" or "Jan 9", to follow "Due". */
export function dayName(date: string, today: string) {
  if (date < today) return shortDate(date);
  const label = dueLabel(date, today)!;
  return label === "Today" || label === "Tomorrow" ? label.toLowerCase() : label;
}

const projectsOf = (d: DashboardData) => [...d.areas.areas.flatMap((a) => a.projects), ...d.areas.unsorted];

/** The list without the item, and where in it the item would land. */
function slot<T extends { id: string }>(rows: T[], id: string, target: string, after: boolean) {
  const rest = rows.filter((r) => r.id !== id);
  const at = rest.findIndex((r) => r.id === target) + (after ? 1 : 0);
  return { rest, at, same: rows.findIndex((r) => r.id === id) === at };
}

/** A number between two neighbors. `step` is which way numbers run down the list. */
function between(above: number | undefined, below: number | undefined, step: 1 | -1): number {
  if (above === undefined) return (below ?? 0) - step;
  if (below === undefined) return above + step;
  return (above + below) / 2;
}

/** The tasks a task can trade places with: same home, same date, same importance. */
function taskPeers(d: DashboardData, of: Task): Task[] {
  const place = placer(d.areas);
  const home = place(of);
  return d.openTasks
    .filter((t) => {
      const p = place(t);
      return p.project?.id === home.project?.id && p.area?.id === home.area?.id && dueKey(t) === dueKey(of) && t.priority === of.priority;
    })
    .sort(byDue);
}

const projectPeers = (d: DashboardData, of: ProjectWithCounts) =>
  projectsOf(d)
    .filter((p) => p.area_id === of.area_id && p.status === of.status && !p.archived_at)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));

const liveAreas = (d: DashboardData) => d.areas.areas.filter((a) => !a.archived_at);

export function planMove(d: DashboardData, item: Item, spot: Spot, after: boolean): Plan {
  if (item.type === spot.type && item.id === spot.id) return "stay";
  const mark = after ? "after" : "before";
  const areaName = (id: string | null) => d.areas.areas.find((a) => a.id === id)?.name ?? "Not filed";

  switch (item.type) {
    case "task": {
      const task = [...d.openTasks, ...d.doneTasks].find((t) => t.id === item.id);
      if (!task) return null;
      if (spot.type === "day") {
        if (task.status === "done") return null;
        if (task.due_date === spot.id) return "stay";
        return {
          label: `Due ${dayName(spot.id, d.today)}`,
          mark: "in",
          op: { type: "edit", id: task.id, patch: { due_date: spot.id } },
          save: { do: "task", id: task.id, input: { due_date: spot.id } },
        };
      }
      if (spot.type === "stage") {
        const status = spot.id as Stage;
        if (task.status === status) return "stay";
        return {
          label: STAGES[status],
          mark: "in",
          op: status === "done" ? { type: "done", id: task.id } : task.status === "done" ? { type: "reopen", id: task.id, status } : { type: "edit", id: task.id, patch: { status } },
          save: { do: "task", id: task.id, input: { status } },
        };
      }
      const place = placer(d.areas);
      const from = place(task);
      if (spot.type === "task") {
        // A line between two tasks, only where the task would really stay put.
        const other = d.openTasks.find((t) => t.id === spot.id);
        if (!other || task.status === "done" || dueKey(other) !== dueKey(task) || other.priority !== task.priority) return null;
        const to = place(other);
        const { rest, at, same } = slot(taskPeers(d, other), task.id, other.id, after);
        if (same) return "stay";
        const position = between(rest[at - 1]?.position, rest[at]?.position, -1);
        const moved = to.project?.id !== from.project?.id || to.area?.id !== from.area?.id;
        const where = filing(to.project?.id, to.area?.id);
        return {
          label: moved ? `Move to ${to.project?.name ?? to.area?.name ?? "Not filed"}` : "Put it here",
          mark,
          op: { type: "edit", id: task.id, patch: { position, ...(moved ? where.patch : {}) } },
          save: { do: "task", id: task.id, input: { position, ...(moved ? where.input : {}) } },
        };
      }
      const to = destination(d, spot);
      if (!to) return null;
      if (from.project?.id === to.project && (to.project || from.area?.id === to.area)) return "stay";
      const where = filing(to.project, to.area);
      return {
        label: !to.project && from.project && from.area && from.area.id === to.area ? `${to.label}, no project` : to.label,
        mark: "in",
        op: { type: "edit", id: task.id, patch: where.patch },
        save: { do: "task", id: task.id, input: where.input },
      };
    }

    case "thought": {
      const c = [...d.captures, ...d.resurfaced].find((x) => x.id === item.id);
      if (!c) return null;
      if (spot.type === "day") {
        const title = c.content.split("\n")[0].slice(0, 200);
        const task = draftTask(d.userId, { title, project: c.project_id, area: c.area_id, due_date: spot.id }, new Date(d.nowIso));
        return { label: `Make it a task, due ${dayName(spot.id, d.today)}`, mark: "in", op: { type: "capture-to-task", id: c.id, task }, save: { do: "thought-to-task", id: c.id, due: spot.id } };
      }
      const to = destination(d, spot);
      if (!to) return null;
      const from = placer(d.areas)(c);
      if (from.project?.id === to.project && (to.project || from.area?.id === to.area)) return "stay";
      const { patch, input } = filing(to.project, to.area);
      return { label: to.label, mark: "in", op: { type: "edit-capture", id: c.id, patch }, save: { do: "file-thought", id: c.id, ...input } };
    }

    case "project": {
      const project = projectsOf(d).find((p) => p.id === item.id);
      if (!project) return null;
      if (spot.type === "project") {
        const other = projectsOf(d).find((p) => p.id === spot.id);
        if (!other || other.status !== project.status || other.archived_at) return null;
        const { rest, at, same } = slot(projectPeers(d, other), project.id, other.id, after);
        if (same) return "stay";
        const position = between(rest[at - 1]?.position, rest[at]?.position, 1);
        const moved = other.area_id !== project.area_id;
        return {
          label: moved ? `Move to ${areaName(other.area_id)}` : "Put it here",
          mark,
          op: { type: "edit-project", id: project.id, patch: { position, ...(moved ? { area_id: other.area_id } : {}) } },
          save: { do: "project", id: project.id, input: { position, ...(moved ? { area: other.area_id } : {}) } },
        };
      }
      if (spot.type !== "area" && spot.type !== "none") return null;
      const area = spot.type === "area" ? spot.id : null;
      if (project.area_id === area) return "stay";
      return {
        label: `Move to ${areaName(area)}`,
        mark: "in",
        op: { type: "edit-project", id: project.id, patch: { area_id: area } },
        save: { do: "project", id: project.id, input: { area } },
      };
    }

    case "area": {
      if (spot.type !== "area") return null;
      const areas = liveAreas(d);
      const area = areas.find((a) => a.id === item.id);
      if (!area || !areas.some((a) => a.id === spot.id)) return null;
      const { rest, at, same } = slot(areas, area.id, spot.id, after);
      if (same) return "stay";
      const [above, below] = [rest[at - 1]?.position, rest[at]?.position];
      const ids = rest.map((a) => a.id);
      ids.splice(at, 0, area.id);
      return {
        label: "Put it here",
        mark,
        op: { type: "order-areas", ids },
        save: { do: "area", id: area.id, position: above !== undefined && above === below ? null : between(above, below, 1), ids },
      };
    }

    case "habit": {
      if (spot.type !== "area") return null;
      const habit = d.habits.find((h) => h.id === item.id);
      if (!habit) return null;
      if (habit.area_id === spot.id) return "stay";
      return {
        label: `Move to ${areaName(spot.id)}`,
        mark: "in",
        op: { type: "edit-habit", id: habit.id, patch: { area_id: spot.id } },
        save: { do: "habit", id: habit.id, area: spot.id },
      };
    }

    // The calendar page moves its own events.
    case "event":
      return null;
  }
}

/** One step up or down the list, for the keyboard. */
export function planNudge(d: DashboardData, item: Item, by: 1 | -1): Move | null {
  const peers =
    item.type === "task"
      ? d.openTasks.filter((t) => t.id === item.id).flatMap((t) => taskPeers(d, t))
      : item.type === "project"
        ? projectsOf(d).filter((p) => p.id === item.id).flatMap((p) => projectPeers(d, p))
        : item.type === "area"
          ? liveAreas(d)
          : [];
  const next = peers[peers.findIndex((p) => p.id === item.id) + by];
  if (!next || (item.type !== "task" && item.type !== "project" && item.type !== "area")) return null;
  const plan = planMove(d, item, { type: item.type, id: next.id }, by > 0);
  return plan === "stay" ? null : plan;
}

/** Where a spot files things. */
function destination(d: DashboardData, spot: Spot): { project?: string; area?: string; label: string } | null {
  if (spot.type === "none") return { label: "Move to Not filed" };
  if (spot.type === "project") {
    const p = projectsOf(d).find((x) => x.id === spot.id);
    return p ? { project: p.id, area: p.area_id ?? undefined, label: `Move to ${p.name}` } : null;
  }
  if (spot.type === "area") {
    const a = d.areas.areas.find((x) => x.id === spot.id);
    return a ? { area: a.id, label: `Move to ${a.name}` } : null;
  }
  return null;
}

/** A project brings its own area, so only one of the two is set. */
function filing(project: string | undefined, area: string | undefined) {
  const input = { project: project ?? null, area: project ? null : (area ?? null) };
  return { input, patch: { project_id: input.project, area_id: input.area } };
}
