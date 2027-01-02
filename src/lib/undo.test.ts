import { describe, expect, it } from "vitest";
import { reduce } from "./changes";
import type { ActionRow, DashboardData } from "./dashboard-types";
import { historyOf, revertSummary } from "./undo";

let n = 0;
const at = (s: number) => new Date(Date.parse("2027-01-02T04:00:00Z") + s * 1000).toISOString();
/** A line of the log. Each comes a minute after the one before, unless told. */
const line = (summary: string, over: Partial<ActionRow> = {}): ActionRow => {
  n += 1;
  return { id: `l${n}`, user_id: "u", actor_kind: "user", bot_id: null, bot: null, tool: "update_task", entity_type: "task", entity_id: "t1", before: null, after: null, summary, created_at: at(n * 60), reverted_at: null, reverted_by: null, ...over } as ActionRow;
};
const page = (actions: ActionRow[], over: object = {}) =>
  ({ userId: "u", nowIso: at(0), today: "2027-01-02", openTasks: [], doneTasks: [], doneCount: 0, captures: [], resurfaced: [], reminders: [], habits: [], people: [], refs: [], areas: { areas: [], unsorted: [] }, actions, ...over }) as unknown as DashboardData;
const names = (d: DashboardData, way: "undo" | "redo") => historyOf(d.actions)[way].map((s) => s.lines.at(-1)!.summary);
const press = (d: DashboardData, way: "undo" | "redo") => reduce(d, { type: "revert", lines: [...historyOf(d.actions)[way].at(-1)!.lines].reverse() });

describe("undo and redo", () => {
  it("walks back and forward through your own changes", () => {
    let d = page([line("C"), line("B"), line("by an agent", { actor_kind: "bot" }), line("hi", { tool: "message", entity_type: "message", entity_id: null }), line("A")].reverse().reverse());
    d = { ...d, actions: [...d.actions].sort((a, b) => b.created_at.localeCompare(a.created_at)) };
    expect(names(d, "undo")).toEqual(["C", "B", "A"]);
    d = press(press(d, "undo"), "undo");
    expect([names(d, "undo"), names(d, "redo")]).toEqual([["C"], ["Reverted: A", "Reverted: B"]]);
    d = press(d, "redo");
    expect([names(d, "undo"), names(d, "redo")]).toEqual([["C", "Redid: B"], ["Reverted: A"]]);
    d = press(press(d, "redo"), "undo");
    expect([names(d, "undo"), names(d, "redo")]).toEqual([["C", "Redid: B"], ["Reverted: A"]]);
    expect(names({ ...d, actions: [line("New"), ...d.actions] }, "redo")).toEqual([]);
  });

  it("names a change once, however often it goes back and forth", () => {
    expect(revertSummary("update_task", "A")).toBe("Reverted: A");
    expect(revertSummary("revert_action", "Reverted: A")).toBe("Redid: A");
    expect(revertSummary("revert_action", "Redid: A")).toBe("Reverted: A");
    // Lines written before redo had a name.
    expect(revertSummary("revert_action", "Reverted: Reverted: A")).toBe("Reverted: A");
    expect(revertSummary("update_task", "Reverted: my own words")).toBe("Reverted: my own words");
  });

  it("goes past what could not be taken back", () => {
    const [a, b] = [line("A"), line("B")];
    expect(historyOf([b, a], [b.id]).undo.map((s) => s.lines[0].id)).toEqual([a.id]);
  });

  it("takes back a new order of areas in one go, and nothing else with it", () => {
    const move = (id: string, from: number, to: number, s: number) => line("Updated area", { tool: "update_area", entity_type: "area", entity_id: id, before: { id, position: from }, after: { id, position: to }, created_at: at(90_000 + s) });
    const area = (id: string, position: number) => ({ id, position, projects: [] });
    let d = page([move("b", 1, 0, 1), move("a", 0, 1, 0), line("Before")], { areas: { areas: [area("b", 0), area("a", 1)], unsorted: [] } });
    d = press(d, "undo");
    expect(d.areas.areas.map((a) => a.id)).toEqual(["a", "b"]);
    expect(names(d, "undo")).toEqual(["Before"]);
    d = press(d, "redo");
    expect(d.areas.areas.map((a) => a.id)).toEqual(["b", "a"]);
    const two = [line("Completed 2", { tool: "complete_task", entity_id: "t2", created_at: at(99_001) }), line("Completed 1", { tool: "complete_task", created_at: at(99_000) })];
    expect(historyOf(two).undo).toHaveLength(2);
    const pasted = ["a", "b", "c"].map((id, i) => line(id, { tool: "create_tasks", entity_id: id, created_at: at(99_010 + i) })).reverse();
    expect(historyOf(pasted).undo.map((s) => s.lines.length)).toEqual([3]);
    const copied = [...pasted, line("Copied", { tool: "copy_project", entity_type: "project", entity_id: "p", created_at: at(99_009) })];
    expect(historyOf(copied).undo.map((s) => s.lines.length)).toEqual([4]);
  });
});

describe("undo shown before it is saved", () => {
  const task = { id: "t1", title: "Milk", status: "todo", priority: 0, deleted_at: null, completed_at: null };
  const undo = (d: DashboardData, l: ActionRow) => reduce(d, { type: "revert", lines: [l] });

  it("reopens, brings back, takes out and renames a task", () => {
    const done = { ...task, status: "done", completed_at: at(0) };
    const d = undo(page([], { doneTasks: [done], doneCount: 5 }), line("x", { before: task, after: done }));
    expect([d.openTasks[0].status, d.doneTasks.length, d.doneCount]).toEqual(["todo", 0, 4]);
    expect(undo(page([]), line("x", { before: task, after: { ...task, deleted_at: at(0) } })).openTasks).toHaveLength(1);
    expect(undo(page([], { openTasks: [task] }), line("x", { after: task })).openTasks).toEqual([]);
    // Someone raised the priority after you renamed it: that stays.
    const now = { ...task, title: "Oat milk", priority: 3 };
    expect(undo(page([], { openTasks: [now] }), line("x", { before: task, after: { ...task, title: "Oat milk" } })).openTasks[0]).toMatchObject({ title: "Milk", priority: 3 });
  });

  it("brings back a deleted area with its projects, and a habit's day", () => {
    const area = { id: "a", name: "A", position: 0, deleted_at: null };
    const d = undo(page([], { areas: { areas: [], unsorted: [{ id: "p", area_id: "a" }] } }), line("x", { entity_type: "area", entity_id: "a", before: area, after: { ...area, deleted_at: at(0) } }));
    expect([d.areas.areas[0].projects.length, d.areas.unsorted.length]).toEqual([1, 0]);
    const habit = { id: "h", today_progress: 3, week: [{ date: "2027-01-02", progress: 3 }] };
    expect(undo(page([], { habits: [habit] }), line("x", { entity_type: "habit_log", entity_id: "log", after: { id: "log", habit_id: "h", date: "2027-01-02", progress: 3 } })).habits[0].today_progress).toBe(0);
  });
});
