import { describe, expect, it } from "vitest";
import { findMentions, nameFromHandle, splitMentions, type Target } from "./mentions";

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
