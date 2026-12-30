import { describe, expect, it } from "vitest";
import { findMentions, nameFromHandle, splitMentions, type Target, mentionAt, newPersonName, pastName } from "./mentions";
import { best, fit } from "./find";

const anna: Target = { type: "person", id: "1", label: "Anna" };
const annaRossi: Target = { type: "person", id: "2", label: "Anna Rossi" };
const doc: Target = { type: "ref", id: "3", label: "Q3 budget (final)" };
const all = [anna, annaRossi, doc];
const labels = (text: string, targets = all) => findMentions(text, targets).map((m) => [m.label, m.target?.id ?? null]);

describe("findMentions", () => {
  it("prefers the longest known name", () => {
    expect(labels("Lunch with @Anna Rossi and @anna tomorrow")).toEqual([["Anna Rossi", "2"], ["anna", "1"]]);
  });
  it("finds a name written as one word", () => {
    expect(labels("Call @AnnaRossi")).toEqual([["AnnaRossi", "2"]]);
  });
  it("matches titles with spaces and punctuation", () => {
    expect(labels("Read @Q3 budget (final), then reply")).toEqual([["Q3 budget (final)", "3"]]);
  });
  it("does not stop inside a longer word", () => {
    expect(labels("Ask @Annabel")).toEqual([["Annabel", null]]);
  });
  it("sees a new capitalized name, without the possessive", () => {
    expect(labels("Pick up @Marco's bike")).toEqual([["Marco", null]]);
  });
  it("ignores addresses, times and lowercase words", () => {
    expect(labels("Mail me@example.com @5pm @home")).toEqual([]);
  });
});

it("reads a handle as a name", () => {
  expect(nameFromHandle("AnnaRossi")).toBe("Anna Rossi");
  expect(nameFromHandle("McDonald")).toBe("McDonald");
  expect(nameFromHandle("Anna")).toBe("Anna");
});

it("splits text into parts that can be drawn", () => {
  expect(splitMentions("Hi @Anna!", all)).toEqual([{ text: "Hi " }, { text: "@Anna", target: anna }, { text: "!" }]);
  expect(splitMentions("@Nobody yet", all)).toEqual([{ text: "@Nobody yet" }]);
});

describe("the @ menu", () => {
  it("knows when an @ is being typed", () => {
    expect(mentionAt("Lunch with @An", 14)).toEqual({ start: 11, end: 14, query: "An" });
    expect(mentionAt("Lunch with @", 12)?.query).toBe("");
    expect(mentionAt("Lunch with @Anna Ro and", 19)?.query).toBe("Anna Ro");
    expect(mentionAt("me@example.com", 14)).toBeNull();
    expect(mentionAt("meet @ noon", 11)).toBeNull();
    expect(mentionAt("no at sign", 5)).toBeNull();
  });
  it("closes once a known name is finished", () => {
    expect(pastName("Anna tomorrow", ["Anna"])).toBe(true);
    expect(pastName("Anna", ["Anna"])).toBe(false);
    expect(pastName("Annabel x", ["Anna"])).toBe(false);
  });
  it("offers a new person only for something shaped like a name", () => {
    expect(newPersonName("marco")).toBe("Marco");
    expect(newPersonName("MarcoPolo")).toBe("Marco Polo");
    expect(newPersonName("Marco Polo")).toBe("Marco Polo");
    expect(newPersonName("Marco about lunch")).toBeNull();
    expect(newPersonName("5pm")).toBeNull();
  });
});

describe("fit", () => {
  it("matches word starts in any order, best first", () => {
    expect(fit("Buy oat milk", "milk oat")).toBe(1);
    expect(fit("Buy oat milk", "ilk")).toBe(0);
    expect(fit("José", "jose")).toBe(4);
    expect(fit("a b", "a a")).toBe(0);
    expect(best(["Ship the lab", "Lab", "Labels"], (x) => x, "lab")).toEqual(["Lab", "Labels", "Ship the lab"]);
  });
});
