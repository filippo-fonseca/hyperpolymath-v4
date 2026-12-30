import { describe, expect, it } from "vitest";
import { readCommand } from "./agent-command";

const known = {
  today: "2026-10-12",
  tasks: [
    { id: "1", title: "Do the laundry", place: "Home" },
    { id: "2", title: "Write blog post", place: "Work" },
    { id: "3", title: "Edit blog post", place: "Work" },
    { id: "4", title: "Blog", place: null },
  ],
  areas: [{ id: "a1", name: "Home" }],
  projects: [{ id: "p1", name: "Garden shed" }],
};

describe("typing in the agent window", () => {
  it("finishes a task only when one clearly matches", () => {
    expect(readCommand("done laundry", known)).toEqual({ do: "complete", id: "1" });
    expect(readCommand("finished the write blog post!", known)).toEqual({ do: "complete", id: "2" });
    expect(readCommand("done blog post", known)).toEqual({ do: "message" });
    expect(readCommand("done blog", known)).toEqual({ do: "complete", id: "4" });
    expect(readCommand("done taxes", known)).toEqual({ do: "message" });
  });

  it("adds a task where it says, with its date", () => {
    expect(readCommand("add milk to home", known)).toMatchObject({ do: "create", input: { title: "Milk", area: "a1" } });
    expect(readCommand("add paint the door tomorrow to Garden shed", known)).toMatchObject({
      do: "create",
      input: { title: "Paint the door", project: "p1", due_date: "2026-10-13" },
    });
    // "to the bank" isn't a place, so the words stay.
    expect(readCommand("add walk to the bank", known)).toMatchObject({ do: "create", input: { title: "Walk to the bank" } });
  });

  it("sends anything else to the agent", () => {
    expect(readCommand("move everything to Monday", known)).toEqual({ do: "message" });
  });
});
