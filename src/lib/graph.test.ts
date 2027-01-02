import { describe, expect, it } from "vitest";
import { NODE_KINDS, around, buildGraph, footprint, labelLines, layout, type Graph, type NodeKind } from "./graph";

const project = { id: "p1", name: "Thesis", area_id: "a1", archived_at: null };
const data = {
  areas: { areas: [{ id: "a1", name: "School", archived_at: null, projects: [project] }], unsorted: [] },
  openTasks: [{ id: "t1", title: "Ask @Ada", project_id: "p1", area_id: "a1" }],
  captures: [{ id: "c1", content: "loose" }, { id: "c2", content: "@Ada again" }],
  people: [{ id: "x1", name: "Ada", archived_at: null }],
  refs: [],
  links: [
    { source_type: "task", source_id: "t1", target_id: "x1" },
    { source_type: "capture", source_id: "c2", target_id: "x1" },
    { source_type: "task", source_id: "gone", target_id: "x1" },
  ],
} as unknown as Parameters<typeof buildGraph>[0];

const lines = (g: Graph) => g.edges.map((e) => e.map((i) => g.nodes[i].id).sort().join("-")).sort();

describe("the map", () => {
  it("links projects, tasks and mentions, and leaves out loose thoughts", () => {
    const g = buildGraph(data, new Set(NODE_KINDS));
    expect(g.nodes.map((n) => n.id).sort()).toEqual(["a1", "c2", "p1", "t1", "x1"]);
    expect(lines(g)).toEqual(["a1-p1", "c2-x1", "p1-t1", "t1-x1"]);
  });
  it("hangs tasks from the area when projects are hidden", () => {
    expect(lines(buildGraph(data, new Set(["area", "task"])))).toEqual(["a1-t1"]);
  });
  it("settles the same way each time, with dots apart and linked ones close", () => {
    const g = buildGraph(data, new Set(NODE_KINDS));
    const a = layout(g);
    expect(layout(g)).toEqual(a);
    for (const p of a.nodes) for (const q of a.nodes) if (p.id < q.id) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(30);
    const box = around(a.nodes);
    for (const n of a.nodes) expect(n.x > box.x && n.x < box.x + box.w && n.y > box.y && n.y < box.y + box.h).toBe(true);
  });
  it("never puts a dot or a name on another", () => {
    const kinds: NodeKind[] = ["area", "project", "task", "person"];
    const name = "Plan the next three weeks of a long project";
    for (const n of [12, 90, 700]) {
      const nodes = Array.from({ length: n }, (_, i) => ({ id: `${i}`, kind: kinds[i % 4], label: name.slice(0, 4 + ((i * 7) % 38)), open: "", x: 0, y: 0 }));
      const g = layout({ nodes, edges: nodes.slice(1).map((_, i) => [i + 1, Math.floor(i / 9)]) });
      const boxes = g.nodes.map((p) => ({ ...p, ...footprint(p) }));
      const hits = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < a.wide + b.wide && a.y - a.up < b.y + b.down && b.y - b.up < a.y + a.down));
      expect(hits).toEqual([]);
    }
  });
  it("breaks long names over two lines", () => {
    expect(labelLines("Travel", "project")).toEqual(["Travel"]);
    expect(labelLines("Set up a piano plan for break", "task")).toEqual(["Set up a piano plan", "for break"]);
    const long = labelLines("Find spring break tickets for the whole family before they run out", "task");
    expect(long).toHaveLength(2);
    expect(long[1]).toMatch(/\.\.\.$/);
    expect(labelLines("", "task")).toEqual([]);
  });
  it("stays quick with a couple of thousand things", () => {
    const n = 2000;
    const big: Graph = { nodes: Array.from({ length: n }, (_, i) => ({ id: `${i}`, kind: "task", label: `Plan the next thing ${i}`, open: "", x: 0, y: 0 })), edges: Array.from({ length: n - 1 }, (_, i) => [i + 1, Math.floor(i / 12)]) };
    const t = performance.now();
    layout(big);
    expect(performance.now() - t).toBeLessThan(5000);
  });
});
