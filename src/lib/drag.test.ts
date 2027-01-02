import { describe, expect, it } from "vitest";
import { reduce } from "./changes";
import type { CalendarEvent, DashboardData } from "./dashboard-types";
import { byDue, planMove, planNudge, type Item, type Move, type Spot } from "./drag";
import { shiftEvent } from "./shift-event";

const project = (id: string, area_id: string | null, position: number, status = "active") => ({ id, name: id, area_id, position, status, archived_at: null, created_at: "x" });
const task = (id: string, project_id: string | null, position: number, more = {}) => ({ id, title: id, project_id, area_id: null, position, priority: 0, due_date: null, due_time: null, status: "todo", created_at: "x", ...more });
const base = () =>
  ({
    userId: "u",
    today: "2027-01-02",
    nowIso: "2027-01-02T04:00:00.000Z",
    openTasks: [task("t1", "p1", -1), task("t2", "p1", -2), task("t3", "p1", -3), task("t4", "p2", -4), task("due", "p1", -5, { due_date: "2027-01-02" }), task("loose", null, -6, { area_id: "a" })],
    doneTasks: [task("old", "p1", -7, { status: "done" })],
    captures: [{ id: "c", content: "An idea\nwith more", project_id: null, area_id: null }],
    resurfaced: [],
    habits: [{ id: "h", name: "Run", area_id: "a" }],
    areas: {
      areas: [
        { id: "a", name: "A", position: 0, archived_at: null, projects: [project("p1", "a", 1), project("p2", "a", 2), project("p3", "a", 3), project("slow", "a", 4, "paused")] },
        { id: "b", name: "B", position: 1, archived_at: null, projects: [] },
        { id: "c", name: "C", position: 2, archived_at: null, projects: [] },
      ],
      unsorted: [],
    },
  }) as unknown as DashboardData;

const plan = (item: Item, spot: Spot, after = false, d = base()) => planMove(d, item, spot, after);
const move = (...a: Parameters<typeof plan>) => plan(...a) as Move;
const order = (d: DashboardData, p: string) => d.openTasks.filter((t) => t.project_id === p).sort(byDue).map((t) => t.id);

describe("dropping a task", () => {
  const t1: Item = { type: "task", id: "t1" };
  it("changes where it stands on a board", () => {
    expect(plan(t1, { type: "stage", id: "todo" })).toBe("stay");
    expect(move(t1, { type: "stage", id: "doing" })).toMatchObject({ label: "Doing", op: { type: "edit", patch: { status: "doing" } }, save: { input: { status: "doing" } } });
    expect(move(t1, { type: "stage", id: "done" })).toMatchObject({ op: { type: "done", id: "t1" } });
    const back = move({ type: "task", id: "old" }, { type: "stage", id: "doing" });
    expect(reduce(base(), back.op).openTasks.find((t) => t.id === "old")).toMatchObject({ status: "doing", completed_at: null });
  });
  it("files it in a project or an area, and stays when it is there", () => {
    expect(move(t1, { type: "project", id: "p2" })).toMatchObject({ label: "Move to p2", save: { do: "task", id: "t1", input: { project: "p2", area: null } } });
    expect(move(t1, { type: "area", id: "b" })).toMatchObject({ label: "Move to B", op: { patch: { project_id: null, area_id: "b" } } });
    expect(move(t1, { type: "area", id: "a" }).label).toBe("Move to A, no project");
    expect(move(t1, { type: "none", id: "" })).toMatchObject({ save: { input: { project: null, area: null } } });
    expect(plan(t1, { type: "project", id: "p1" })).toBe("stay");
    expect(plan({ type: "task", id: "loose" }, { type: "area", id: "a" })).toBe("stay");
  });
  it("gives it a date, but not once it is done", () => {
    expect(move(t1, { type: "day", id: "2027-01-03" })).toMatchObject({ label: "Due tomorrow", save: { input: { due_date: "2027-01-03" } } });
    expect(plan({ type: "task", id: "due" }, { type: "day", id: "2027-01-02" })).toBe("stay");
    expect(plan({ type: "task", id: "old" }, { type: "day", id: "2027-01-02" })).toBeNull();
  });
  it("puts it between two others, above all or below all", () => {
    for (const [target, after, want] of [["t2", true, ["t2", "t1", "t3"]], ["t3", true, ["t2", "t3", "t1"]]] as const) {
      const m = move(t1, { type: "task", id: target }, after);
      expect(order(reduce(base(), m.op), "p1")).toEqual(["due", ...want]);
    }
    const top = move({ type: "task", id: "t3" }, { type: "task", id: "t1" });
    expect(order(reduce(base(), top.op), "p1")).toEqual(["due", "t3", "t1", "t2"]);
    expect(plan(t1, { type: "task", id: "t2" })).toBe("stay");
  });
  it("moves and orders in one go, and never where the date would pull it away", () => {
    const m = move(t1, { type: "task", id: "t4" }, true);
    expect(m).toMatchObject({ label: "Move to p2", mark: "after", save: { input: { project: "p2", area: null } } });
    expect(order(reduce(base(), m.op), "p2")).toEqual(["t4", "t1"]);
    expect(plan(t1, { type: "task", id: "due" })).toBeNull();
  });
});

describe("dropping other things", () => {
  it("files a thought, or makes it a task on a day", () => {
    const c: Item = { type: "thought", id: "c" };
    expect(move(c, { type: "project", id: "p1" }).save).toEqual({ do: "file-thought", id: "c", project: "p1", area: null });
    const m = move(c, { type: "day", id: "2027-01-02" });
    expect(m.label).toBe("Make it a task, due today");
    const d = reduce(base(), m.op);
    expect(d.captures).toEqual([]);
    expect(d.openTasks.at(-1)).toMatchObject({ title: "An idea", due_date: "2027-01-02" });
  });
  it("moves a project to an area, or up and down its list", () => {
    expect(move({ type: "project", id: "p1" }, { type: "area", id: "b" }).save).toEqual({ do: "project", id: "p1", input: { area: "b" } });
    const m = move({ type: "project", id: "p1" }, { type: "project", id: "p2" }, true);
    expect(reduce(base(), m.op).areas.areas[0].projects.map((p) => p.id)).toEqual(["p2", "p1", "p3", "slow"]);
    expect(plan({ type: "project", id: "p1" }, { type: "project", id: "slow" })).toBeNull();
  });
  it("reorders areas, and renumbers them when two are tied", () => {
    const m = move({ type: "area", id: "c" }, { type: "area", id: "b" });
    expect(m.save).toEqual({ do: "area", id: "c", position: 0.5, ids: ["a", "c", "b"] });
    const tied = base();
    tied.areas.areas.forEach((a) => (a.position = 0));
    expect(move({ type: "area", id: "c" }, { type: "area", id: "b" }, false, tied).save).toMatchObject({ position: null });
  });
  it("moves a habit to another area", () => {
    expect(move({ type: "habit", id: "h" }, { type: "area", id: "b" }).save).toEqual({ do: "habit", id: "h", area: "b" });
    expect(plan({ type: "habit", id: "h" }, { type: "day", id: "2027-01-02" })).toBeNull();
  });
  it("steps up and down from the keyboard, and stops at the ends", () => {
    expect(order(reduce(base(), planNudge(base(), { type: "task", id: "t1" }, 1)!.op), "p1")).toEqual(["due", "t2", "t1", "t3"]);
    expect(planNudge(base(), { type: "task", id: "t1" }, -1)).toBeNull();
    expect(planNudge(base(), { type: "area", id: "b" }, -1)?.save).toMatchObject({ ids: ["b", "a", "c"] });
  });
});

describe("moving an event", () => {
  const tz = "America/New_York";
  it("keeps the local time over a clock change", () => {
    const e = { start: "2027-03-13T14:00:00.000Z", end: "2027-03-13T15:30:00.000Z", all_day: false } as CalendarEvent;
    expect(shiftEvent(e, 1, tz)).toMatchObject({ next: { start: "2027-03-14T13:00:00.000Z", end: "2027-03-14T14:30:00.000Z" }, patch: { date: "2027-03-14" } });
  });
  it("keeps every day of a long one", () => {
    const e = { start: "2027-01-04", end: "2027-01-07", all_day: true } as CalendarEvent;
    expect(shiftEvent(e, -1, tz)).toMatchObject({ next: { start: "2027-01-03", end: "2027-01-06" }, patch: { date: "2027-01-03", end_date: "2027-01-05" } });
  });
});
