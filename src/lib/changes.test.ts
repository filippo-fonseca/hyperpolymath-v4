import { describe, expect, it } from "vitest";
import { draftCapture, draftLine, draftTask, isDraft, reduce } from "./changes";
import type { DashboardData } from "./dashboard-types";

const project = (id: string, area_id: string | null) => ({ id, name: id, area_id, archived_at: null });
const base = () =>
  ({
    nowIso: "2027-01-02T04:00:00.000Z",
    openTasks: [{ id: "t1", project_id: "p1", area_id: null }],
    doneTasks: [],
    captures: [{ id: "c1", content: "old", project_id: null, area_id: null, resurfaced_at: "x" }],
    resurfaced: [{ id: "c1", content: "old", resurfaced_at: "x" }],
    actions: [{ id: "a1", reverted_at: null }],
    habits: [],
    people: [{ id: "x1", name: "Ann" }],
    areas: {
      areas: [
        { id: "a", name: "A", projects: [project("p1", "a")] },
        { id: "b", name: "B", projects: [] },
      ],
      unsorted: [],
    },
  }) as unknown as DashboardData;

describe("changes shown before they are saved", () => {
  it("puts a new thought first, a new task in the list and a new message on top", () => {
    const c = draftCapture("u", " hi ", { area: "a" });
    const t = draftTask("u", { title: "Milk", project: "p1", area: "a" });
    let d = reduce(base(), { type: "add-capture", capture: c });
    d = reduce(d, { type: "add-task", task: t });
    d = reduce(d, { type: "add-line", line: draftLine("u", "hello") });
    expect(d.captures[0]).toMatchObject({ content: "hi", area_id: "a", project_id: null });
    expect(d.openTasks.at(-1)).toMatchObject({ title: "Milk", project_id: "p1", area_id: null });
    expect(d.actions[0].summary).toBe("hello");
    expect([c, t].every(isDraft)).toBe(true);
    expect(c.id).not.toBe(t.id);
    expect(isDraft({ id: "t1" })).toBe(false);
  });

  it("edits a thought wherever it shows, and takes a seen one out", () => {
    const d = reduce(base(), { type: "edit-capture", id: "c1", patch: { content: "new" } });
    expect([d.captures[0].content, d.resurfaced[0].content]).toEqual(["new", "new"]);
    const seen = reduce(base(), { type: "seen", id: "c1" });
    expect(seen.resurfaced).toEqual([]);
    expect(seen.captures).toHaveLength(1);
  });

  it("moves a project between areas", () => {
    const d = reduce(base(), { type: "edit-project", id: "p1", patch: { area_id: "b" } });
    expect(d.areas.areas.map((a) => a.projects.length)).toEqual([0, 1]);
    expect(reduce(base(), { type: "edit-project", id: "p1", patch: { area_id: null } }).areas.unsorted).toHaveLength(1);
  });

  it("keeps what was inside a deleted area or project", () => {
    expect(reduce(base(), { type: "drop-area", id: "a" }).areas.unsorted.map((p) => p.id)).toEqual(["p1"]);
    const d = reduce(base(), { type: "drop-project", id: "p1" });
    expect(d.areas.areas[0].projects).toEqual([]);
    expect(d.openTasks[0]).toMatchObject({ project_id: null, area_id: "a" });
  });

  it("reorders areas, drops a person and marks a line undone", () => {
    expect(reduce(base(), { type: "order-areas", ids: ["b", "a"] }).areas.areas.map((a) => a.id)).toEqual(["b", "a"]);
    expect(reduce(base(), { type: "drop-item", list: "people", id: "x1" }).people).toEqual([]);
    expect(reduce(base(), { type: "undone", id: "a1" }).actions[0].reverted_at).toBeTruthy();
  });
});
