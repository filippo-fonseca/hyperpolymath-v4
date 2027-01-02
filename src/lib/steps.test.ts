import { describe, expect, it } from "vitest";
import { freshSteps, readSteps, writeSteps } from "./steps";

const notes = "For the kitchen\n- [x] Find a brush\n* [ ] Buy paint\n- [ ] \nNot [ ] a step";

describe("steps", () => {
  it("reads them out of the notes", () => {
    expect(readSteps(notes)).toEqual({ text: "For the kitchen\nNot [ ] a step", steps: [{ text: "Find a brush", done: true }, { text: "Buy paint", done: false }] });
    expect(readSteps(null)).toEqual({ text: "", steps: [] });
  });
  it("writes them back so they read the same", () => {
    const { text, steps } = readSteps(notes);
    expect(readSteps(writeSteps(text, steps))).toEqual({ text, steps });
    expect(writeSteps("", [])).toBeNull();
    expect(writeSteps("", [{ text: "two\nlines", done: false }])).toBe("- [ ] two lines");
  });
  it("starts over for the next time", () => {
    expect(freshSteps("Hi\n- [x] one\n- [ ] two")).toBe("Hi\n- [ ] one\n- [ ] two");
    expect(freshSteps(null)).toBeNull();
  });
});
