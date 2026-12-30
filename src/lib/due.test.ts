import { describe, expect, it } from "vitest";
import { dueReminders, withoutReminders } from "./due";

const now = Date.parse("2026-12-30T20:00:00Z");
const r = (id: string, next_fire_at: string | null, task_id: string | null = null, status = "todo") => ({ id, next_fire_at, task_id, task: task_id ? { status } : null });
const list = [
  r("old", "2026-11-29T21:00:00Z", "t1"),
  r("old2", "2026-12-01T21:00:00Z", "t1"),
  r("finished", "2026-12-02T21:00:00Z", "t2", "done"),
  r("note", "2026-12-30T19:59:00Z"),
  r("later", "2026-12-31T00:00:00Z"),
  r("never", null),
];

describe("due reminders", () => {
  it("lists every one whose time has come, but not for finished tasks", () => {
    expect(dueReminders(list, now).map((x) => x.id)).toEqual(["old", "old2", "note"]);
  });
  it("leaves out the ones closed for now", () => {
    expect(dueReminders(list, now, new Set(["old", "note"])).map((x) => x.id)).toEqual(["old2"]);
  });
  it("drops by id, or every reminder of a finished task", () => {
    expect(withoutReminders(list, { ids: ["old", "note"] }).map((x) => x.id)).toEqual(["old2", "finished", "later", "never"]);
    expect(withoutReminders(list, { taskId: "t1" }).map((x) => x.id)).toEqual(["finished", "note", "later", "never"]);
  });
});
