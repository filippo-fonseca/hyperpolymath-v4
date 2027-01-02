import { describe, expect, it } from "vitest";
import { picksFor, weekOf } from "./plan";

const today = "2027-01-15";
const old = "2026-12-01T12:00:00Z";
const task = (id: string, t: object = {}) => ({ id, title: id, status: "todo", priority: 0, due_date: null, due_time: null, project_id: null, completed_at: null, created_at: old, updated_at: old, ...t });
const project = (id: string, p: object = {}) => ({ id, name: id, status: "active", archived_at: null, created_at: old, updated_at: old, ...p });

describe("plan", () => {
  it("offers what is begun, then due soon, then important, and never what is already due", () => {
    const open = [task("plain"), task("important", { priority: 3 }), task("soon", { due_date: "2027-01-18" }), task("begun", { status: "doing" }), task("today", { due_date: today }), task("far", { due_date: "2027-03-01" })];
    expect(picksFor(open, today).map((t) => t.id)).toEqual(["begun", "soon", "important"]);
  });

  it("looks a week back and a week ahead in the owner's own days", () => {
    const w = weekOf(
      {
        open: [task("late", { due_date: "2027-01-10" }), task("next", { due_date: "2027-01-22" }), task("after", { due_date: "2027-01-23" }), task("step", { project_id: "busy", updated_at: "2027-01-10T12:00:00Z" })],
        // Nine in the evening on the 14th in Costa Rica.
        done: [task("yesterday", { completed_at: "2027-01-15T03:00:00Z" }), task("before", { completed_at: "2027-01-08T12:00:00Z" })],
        projects: [project("busy"), project("quiet"), project("over", { status: "done" }), project("away", { archived_at: old })],
      },
      today,
      "America/Costa_Rica",
    );
    expect([w.from, w.to]).toEqual(["2027-01-09", today]);
    expect(w.days.filter((d) => d.done.length).map((d) => [d.date, d.done.map((t) => t.id)])).toEqual([["2027-01-14", ["yesterday"]]]);
    expect(w.late.map((t) => t.id)).toEqual(["late"]);
    expect(w.ahead.map((t) => t.id)).toEqual(["next"]);
    expect(w.quiet).toMatchObject([{ project: { id: "quiet" }, since: "2026-12-01" }]);
  });
});
