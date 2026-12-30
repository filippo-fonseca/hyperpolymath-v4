import type { DashboardData } from "./dashboard-types";
import { shortDate } from "./format";
import { areaIcon, areaTint, type IconName } from "./area-icons";

// Everything you have as dots and lines: areas, the projects in them, their
// tasks, and every @ between them. Pure, and laid out the same way each time.

export type NodeKind = "area" | "project" | "task" | "thought" | "person" | "ref" | "day";
export type GraphNode = { id: string; kind: NodeKind; label: string; /** What its page is opened with. */ open: string; tint?: string; icon?: IconName; x: number; y: number };
export type Graph = { nodes: GraphNode[]; edges: [number, number][] };

export const NODE_KINDS: NodeKind[] = ["area", "project", "task", "person", "ref", "thought", "day"];

type Source = Pick<DashboardData, "areas" | "openTasks" | "captures" | "people" | "refs" | "links">;

export function buildGraph(data: Source, show: ReadonlySet<NodeKind>): Graph {
  const nodes: GraphNode[] = [];
  const at = new Map<string, number>();
  const pairs = new Set<string>();
  const edges: [number, number][] = [];
  const add = (kind: NodeKind, id: string, label: string, extra: Partial<GraphNode> = {}) => {
    if (!show.has(kind) || at.has(id)) return;
    at.set(id, nodes.length);
    nodes.push({ id, kind, label: label.split("\n")[0].slice(0, 80), open: id, x: 0, y: 0, ...extra });
  };
  const join = (a: string | null | undefined, b: string | null | undefined) => {
    const i = a ? at.get(a) : undefined;
    const j = b ? at.get(b) : undefined;
    if (i === undefined || j === undefined || i === j) return;
    const key = i < j ? `${i}-${j}` : `${j}-${i}`;
    if (pairs.has(key)) return;
    pairs.add(key);
    edges.push([i, j]);
  };

  const areas = data.areas.areas.filter((a) => !a.archived_at);
  const projects = [...areas.flatMap((a) => a.projects), ...data.areas.unsorted].filter((p) => !p.archived_at);
  areas.forEach((a) => add("area", a.id, a.name, { tint: areaTint(a), icon: areaIcon(a) }));
  projects.forEach((p) => add("project", p.id, p.name));
  data.people.filter((p) => !p.archived_at).forEach((p) => add("person", p.id, p.name));
  data.refs.forEach((r) => add("ref", r.id, r.title));
  data.openTasks.forEach((t) => add("task", t.id, t.title));
  // Thoughts, days and events only matter here once they point at something.
  const thoughts = new Map(data.captures.map((c) => [c.id, c]));
  for (const l of data.links) {
    const thought = thoughts.get(l.source_id);
    if (l.source_type === "capture" && thought) add("thought", thought.id, thought.content);
    if ((l.source_type === "day_note" || l.source_type === "event") && l.source_date) add("day", l.source_id, l.source_title ?? shortDate(l.source_date), { open: l.source_date });
  }

  projects.forEach((p) => join(p.id, p.area_id));
  // With projects hidden, a task hangs from its area instead.
  const areaOf = new Map(projects.map((p) => [p.id, p.area_id]));
  data.openTasks.forEach((t) => (t.project_id && at.has(t.project_id) ? join(t.id, t.project_id) : join(t.id, t.area_id ?? (t.project_id ? areaOf.get(t.project_id) : null))));
  data.links.forEach((l) => join(l.source_id, l.target_id));
  return { nodes, edges };
}

const REACH = 260;

/** Push every dot apart, pull linked ones together, and let it settle. Only nearby dots push, so thousands stay quick. */
export function layout({ nodes, edges }: Graph): Graph {
  const n = nodes.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  // A sunflower spiral: spread out, and the same every time.
  for (let i = 0; i < n; i++) {
    const r = 34 * Math.sqrt(i + 0.5);
    x[i] = r * Math.cos(i * 2.399963);
    y[i] = r * Math.sin(i * 2.399963);
  }
  const degree = new Float64Array(n);
  for (const [a, b] of edges) {
    degree[a]++;
    degree[b]++;
  }
  const rounds = n > 1200 ? 90 : n > 400 ? 180 : 320;
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  for (let round = 0; round < rounds; round++) {
    const heat = 26 * (1 - round / rounds) + 0.5;
    dx.fill(0);
    dy.fill(0);
    const cells = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      const key = `${Math.floor(x[i] / REACH)},${Math.floor(y[i] / REACH)}`;
      const cell = cells.get(key);
      if (cell) cell.push(i);
      else cells.set(key, [i]);
    }
    for (const [key, cell] of cells) {
      const [cx, cy] = key.split(",").map(Number);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const other = cells.get(`${cx + ox},${cy + oy}`);
          if (!other) continue;
          for (const i of cell) {
            for (const j of other) {
              if (i === j) continue;
              const ax = x[i] - x[j] || (i - j) * 0.01;
              const ay = y[i] - y[j] || (j - i) * 0.01;
              const d2 = Math.max(ax * ax + ay * ay, 25);
              if (d2 > REACH * REACH) continue;
              const push = 5200 / d2;
              const d = Math.sqrt(d2);
              dx[i] += (ax / d) * push;
              dy[i] += (ay / d) * push;
            }
          }
        }
      }
    }
    for (const [a, b] of edges) {
      const ax = x[b] - x[a];
      const ay = y[b] - y[a];
      const d = Math.sqrt(ax * ax + ay * ay) || 1;
      const pull = ((d - 70) * 0.12) / Math.sqrt(Math.min(degree[a], degree[b]) || 1);
      dx[a] += (ax / d) * pull;
      dy[a] += (ay / d) * pull;
      dx[b] -= (ax / d) * pull;
      dy[b] -= (ay / d) * pull;
    }
    for (let i = 0; i < n; i++) {
      dx[i] -= x[i] * 0.012;
      dy[i] -= y[i] * 0.012;
      const step = Math.hypot(dx[i], dy[i]) || 1;
      const go = Math.min(step, heat) / step;
      x[i] += dx[i] * go;
      y[i] += dy[i] * go;
    }
  }
  return { nodes: nodes.map((node, i) => ({ ...node, x: Math.round(x[i] * 10) / 10, y: Math.round(y[i] * 10) / 10 })), edges };
}

export type Box = { x: number; y: number; w: number; h: number };

/** The view that shows these dots with room around them. */
export function around(nodes: { x: number; y: number }[], pad = 70): Box {
  if (!nodes.length) return { x: -200, y: -150, w: 400, h: 300 };
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.max(x1 - x0 + pad * 2, 480);
  const h = Math.max(y1 - y0 + pad * 2, 340);
  return { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
}
