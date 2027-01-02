import { describe, expect, it } from "vitest";
import { draftCapture } from "./changes";
import type { Capture } from "./dashboard-types";
import { authorOf, feedPosts, splitUrls } from "./feed";

const post = (id: string, day: number, more: Partial<Capture> = {}): Capture => ({ ...draftCapture("u", id, {}, new Date(Date.UTC(2027, 0, day))), id, ...more });
const ids = (rows: Capture[]) => rows.map((c) => c.id);

describe("feed", () => {
  const back = post("old", 1, { resurfaced_at: "2027-01-09T00:00:00.000Z" });
  const captures = [post("new", 8), post("filed", 7, { project_id: "p" }), back];

  it("puts a thought that came back on top, once", () => {
    expect(ids(feedPosts(captures, [back], "all"))).toEqual(["old", "new", "filed"]);
  });
  it("keeps one that came back from beyond the loaded page", () => {
    expect(ids(feedPosts(captures.slice(0, 2), [back], "all"))).toEqual(["old", "new", "filed"]);
  });
  it("filters by tab", () => {
    expect(ids(feedPosts(captures, [back], "loose"))).toEqual(["old", "new"]);
    expect(ids(feedPosts(captures, [back], "back"))).toEqual(["old"]);
  });
  it("credits the agent that wrote it, and you otherwise", () => {
    const bots = [{ name: "Scout" }];
    expect(authorOf("Scout", bots)).toEqual({ bot: bots[0], via: null });
    expect(authorOf("you", bots)).toEqual({ bot: null, via: null });
    expect(authorOf("shortcut", bots)).toEqual({ bot: null, via: "shortcut" });
  });
  it("finds web addresses without the punctuation around them", () => {
    expect(splitUrls("see https://a.co/x_(y), ok")).toEqual([{ text: "see " }, { text: "https://a.co/x_(y)", url: "https://a.co/x_(y)" }, { text: ", ok" }]);
    expect(splitUrls("(https://a.co/x).").map((p) => p.url ?? p.text)).toEqual(["(", "https://a.co/x", ")."]);
    expect(splitUrls("none")).toEqual([{ text: "none" }]);
  });
});
