import { describe, expect, it } from "vitest";
import { draftCapture, draftLine, draftTask, isDraft, newArea, newHabit, newPerson, newProject, newReminder, reduce } from "./changes";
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
    d = reduce(d, { type: "add-tasks", tasks: [t] });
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

  it("pauses a scheduled job", () => {
    const d = { ...base(), routines: [{ id: "r1", enabled: true }] } as unknown as DashboardData;
    expect(reduce(d, { type: "edit-routine", id: "r1", patch: { enabled: false } }).routines[0].enabled).toBe(false);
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

  it("adds areas, projects, people, habits and reminders under the id they are saved with", () => {
    const now = new Date("2027-01-02T15:00:00Z"); // a Saturday, 10:00 in New York
    const area = newArea("u", "C", now);
    const project = newProject("u", "P", area.id, now);
    const habit = newHabit("u", { name: "Run", days_of_week: [6], area: area.id }, "2027-01-02", now);
    const late = newReminder("u", { task: null, message: "late", schedule: { type: "once", date: "2027-01-03", time: "09:00" } }, "America/New_York", now);
    const soon = newReminder("u", { task: null, message: "soon", schedule: { type: "once", date: "2027-01-02", time: "11:00" } }, "America/New_York", now);
    let d: DashboardData = { ...base(), reminders: [] };
    for (const op of [
      { type: "add-area", area },
      { type: "add-project", project },
      { type: "add-person", person: newPerson("u", "Bo", now) },
      { type: "add-habit", habit },
      { type: "add-reminder", reminder: late },
      { type: "add-reminder", reminder: soon },
    ] as const) {
      d = reduce(d, op);
    }
    expect(d.areas.areas.at(-1)?.projects.map((p) => p.id)).toEqual([project.id]);
    expect(project.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(d.people).toHaveLength(2);
    expect(habit.week.filter((w) => w.scheduled).map((w) => w.date)).toEqual(["2027-01-02"]);
    expect(habit.scheduled_today).toBe(true);
    expect(d.reminders.map((r) => r.message)).toEqual(["soon", "late"]);
    expect(soon.next_fire_at).toBe("2027-01-02T16:00:00.000Z");
  });
});
