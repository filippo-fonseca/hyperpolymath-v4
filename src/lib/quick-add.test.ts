import { describe, expect, it } from "vitest";
import { explain, parseQuickAdd, pastedLines, readTime } from "./quick-add";

// 2026-10-22 is a Thursday.
const today = "2026-10-22";
const projects = [
  { id: "p-admin", name: "Admin" },
  { id: "p-side", name: "Side project" },
  { id: "p-sidequest", name: "Side" },
];
const parse = (s: string) => parseQuickAdd(s, { today, projects });

describe("parseQuickAdd", () => {
  it("leaves plain titles alone", () => {
    expect(parse("Buy milk")).toEqual({ title: "Buy milk", tokens: [] });
  });

  it("reads today, tomorrow and weekday names", () => {
    expect(parse("Buy milk today").due_date).toBe("2026-10-22");
    expect(parse("Buy milk Tomorrow").due_date).toBe("2026-10-23");
    expect(parse("Pay rent friday").due_date).toBe("2026-10-23");
    expect(parse("Pay rent monday").due_date).toBe("2026-10-26");
    // Today's own weekday means next week.
    expect(parse("Team sync thursday").due_date).toBe("2026-10-29");
  });

  it("reads 12h and 24h times, with or without at", () => {
    expect(parse("Call mom 5pm").due_time).toBe("17:00");
    expect(parse("Call mom at 5:30 PM").due_time).toBe("17:30");
    expect(parse("Call mom 12am").due_time).toBe("00:00");
    expect(parse("Call mom 12pm").due_time).toBe("12:00");
    expect(parse("Standup 09:15").due_time).toBe("09:15");
    expect(parse("Standup at 17:00").title).toBe("Standup");
    expect(parse("Room 13pm").due_time).toBeUndefined();
  });

  it("maps p1 to p4 onto the stored 3 to 0 scale", () => {
    expect(parse("Taxes p1").priority).toBe(3);
    expect(parse("Taxes P2").priority).toBe(2);
    expect(parse("Taxes p3").priority).toBe(1);
    expect(parse("Taxes p4").priority).toBe(0);
    expect(parse("Taxes p5").priority).toBeUndefined();
  });

  it("matches projects by name, longest first, and squashed names", () => {
    expect(parse("Email the lawyer #admin").project_id).toBe("p-admin");
    expect(parse("Ship it #Side project now").project_id).toBe("p-side");
    expect(parse("Ship it #Side now").project_id).toBe("p-sidequest");
    expect(parse("Ship it #SideProject").project_id).toBe("p-side");
    expect(parse("Ship it #unknown").project_id).toBeUndefined();
    expect(parse("Ship it #unknown").title).toBe("Ship it #unknown");
  });

  it("strips the tokens and reports where they were", () => {
    const r = parse("Call the bank tomorrow at 5pm p1 #Admin");
    expect(r).toMatchObject({ title: "Call the bank", due_date: "2026-10-23", due_time: "17:00", priority: 3, project_id: "p-admin" });
    expect(r.tokens.map((t) => [t.kind, t.text])).toEqual([
      ["date", "tomorrow"],
      ["time", "at 5pm"],
      ["priority", "p1"],
      ["project", "#Admin"],
    ]);
  });

  it("keeps the last mention of a kind and leaves the others as text", () => {
    const r = parse("Plan today, no wait tomorrow");
    expect(r.due_date).toBe("2026-10-23");
    expect(r.title).toBe("Plan today, no wait");
  });

  it("needs whole words", () => {
    expect(parse("Todays plan").due_date).toBeUndefined();
    expect(parse("Fix bp1 sensor").priority).toBeUndefined();
    expect(parse("Pay 5pmx").due_time).toBeUndefined();
    expect(parse("Pay today.").due_date).toBe("2026-10-22");
  });

  it("reads dates said other ways", () => {
    const due = (s: string) => parse(s).due_date;
    expect(due("Midterm jan 20")).toBe("2027-01-20");
    expect(due("Midterm 20th January")).toBe("2027-01-20");
    expect(due("Trip on Dec 5, 2027")).toBe("2027-12-05");
    expect(due("Party feb 29")).toBe("2028-02-29");
    expect(due("Party feb 30")).toBeUndefined();
    expect(due("Renew in 3 days")).toBe("2026-10-25");
    expect(due("Renew in a week")).toBe("2026-10-29");
    expect(due("Renew in 4 months")).toBe("2027-02-22");
    expect(due("Email Sam next week")).toBe("2026-10-26");
    expect(due("Email Sam next friday")).toBe("2026-10-30");
    expect(due("Email Sam by fri")).toBe("2026-10-23");
    expect(due("Clean this weekend")).toBe("2026-10-24");
    expect(parse("Pay rent on friday").title).toBe("Pay rent");
  });

  it("leaves ordinary words alone", () => {
    for (const s of ["Sit in the sun", "Write the weekly report", "Read chapter 3 in May", "Thank every person", "March for science", "Buy 3 day passes"]) {
      expect(parse(s), s).toEqual({ title: s, tokens: [] });
    }
  });

  it("reads repeats and the first day they fall on", () => {
    const every = (s: string) => {
      const { title, due_date, recurrence } = parse(s);
      return [title, due_date, recurrence];
    };
    expect(every("Vitamins every day")).toEqual(["Vitamins", "2026-10-22", { freq: "daily", interval: 1 }]);
    expect(every("Standup every weekday 9am")).toEqual(["Standup", "2026-10-22", { freq: "weekly", interval: 1, days: [1, 2, 3, 4, 5] }]);
    expect(every("Trash every monday")).toEqual(["Trash", "2026-10-26", { freq: "weekly", interval: 1, days: [1] }]);
    expect(every("Gym every mon, wed and fri")).toEqual(["Gym", "2026-10-23", { freq: "weekly", interval: 1, days: [1, 3, 5] }]);
    expect(every("Laundry every other week")).toEqual(["Laundry", "2026-10-22", { freq: "weekly", interval: 2 }]);
    expect(every("Water plants every 3 days")).toEqual(["Water plants", "2026-10-22", { freq: "daily", interval: 3 }]);
    expect(every("Rent every 1st")).toEqual(["Rent", "2026-11-01", { freq: "monthly", interval: 1, month_day: 1 }]);
    expect(every("Mom's birthday every mar 3")).toEqual(["Mom's birthday", "2027-03-03", { freq: "monthly", interval: 12, month_day: 3 }]);
    // A date of its own says when it starts.
    expect(every("Review every month jan 5")).toEqual(["Review", "2027-01-05", { freq: "monthly", interval: 1 }]);
  });

  it("splits a pasted list into lines without its bullets", () => {
    expect(pastedLines("- Milk\n* Eggs\r\n\n3. Bread\n- [ ] Jam\n4 lemons")).toEqual(["Milk", "Eggs", "Bread", "Jam", "4 lemons"]);
  });

  it("can be told to leave a kind alone, and says what it understood", () => {
    expect(parseQuickAdd("Plan friday lunch 1pm", { today, ignore: ["date"] })).toMatchObject({ title: "Plan friday lunch", due_time: "13:00" });
    expect(explain(parse("Trash every monday 8pm p1 #admin"), today, projects).map((e) => e.label)).toEqual(["Every Monday, from Mon, Oct 26", "8pm", "High priority", "Admin"]);
  });
});

it("a time on its own reads the way people write it", () => {
  expect(["7:15pm", "7 pm", "19:15", "7", "0", "24", "soon"].map(readTime)).toEqual(["19:15", "19:00", "19:15", "07:00", "00:00", null, null]);
});
