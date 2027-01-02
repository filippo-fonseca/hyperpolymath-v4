import type { DashboardData } from "./dashboard-types";
import { shortDate } from "./format";
import { areaIcon, areaTint, type IconName } from "./area-icons";

// Everything you have as dots and lines: areas, the projects in them, their
// tasks, and every @ between them. Pure, and laid out the same way each time.

export type NodeKind = "area" | "project" | "task" | "thought" | "person" | "ref" | "day";
export type GraphNode = { id: string; kind: NodeKind; label: string; /** What its page is opened with. */ open: string; tint?: string; icon?: IconName; x: number; y: number; /** The name as drawn under it. Filled in by `layout`. */ lines?: string[] };
export type Graph = { nodes: GraphNode[]; edges: [number, number][] };

export const NODE_KINDS: NodeKind[] = ["area", "project", "task", "person", "ref", "thought", "day"];

/** How big each dot is drawn. */
export const SIZE: Record<NodeKind, number> = { area: 34, project: 26, person: 28, ref: 22, task: 13, thought: 18, day: 18 };
export const TEXT = { size: (kind: NodeKind) => (kind === "area" ? 15 : 12), line: (kind: NodeKind) => (kind === "area" ? 17 : 14) };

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

/** About how wide some text is in bold Arimo. A little too wide is fine, too narrow makes names touch. */
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const c of text) em += /[ijl.,:;'|!I ]/.test(c) ? 0.33 : /[frt()\-/"]/.test(c) ? 0.42 : /[mwMW@%]/.test(c) ? 0.94 : /[A-Z&]/.test(c) ? 0.75 : c > "\u024f" ? 1.1 : 0.6;
  return em * size;
}

/** A name on one or two short lines, cut with dots when it's longer. */
export function labelLines(label: string, kind: NodeKind): string[] {
  const size = TEXT.size(kind);
  const max = size * 10;
  const fits = (t: string) => textWidth(t, size) <= max;
  const cut = (t: string) => {
    const chars = [...t];
    while (chars.length && !fits(`${chars.join("")}...`)) chars.pop();
    return `${chars.join("").trimEnd()}...`;
  };
  const words = label.split(/\s+/).filter(Boolean);
  let first = "";
  while (words.length && fits(first ? `${first} ${words[0]}` : words[0])) first = first ? `${first} ${words.shift()}` : words.shift()!;
  const rest = words.join(" ");
  if (!rest) return first ? [first] : [];
  // One word too long for a line.
  if (!first) return [cut(rest)];
  return [first, fits(rest) ? rest : cut(rest)];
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
  const named = nodes.map((node) => ({ ...node, lines: labelLines(node.label, node.kind) }));
  separate(x, y, named.map(footprint));
  return { nodes: named.map((node, i) => ({ ...node, x: Math.round(x[i] * 10) / 10, y: Math.round(y[i] * 10) / 10 })), edges };
}

/** The room a dot and its name take, measured from the middle of the dot. */
export function footprint({ kind, label, lines = labelLines(label, kind) }: Pick<GraphNode, "kind" | "label" | "lines">) {
  const half = SIZE[kind] / 2;
  const wide = Math.max(half, ...lines.map((t) => textWidth(t, TEXT.size(kind)) / 2));
  return { wide, up: half, down: half + (lines.length ? 4 + lines.length * TEXT.line(kind) : 0) };
}

const GAP = 6;

/** Nudge things apart until no dot or name sits on another, moving each as little as it can. */
function separate(x: Float64Array, y: Float64Array, prints: ReturnType<typeof footprint>[]) {
  const n = x.length;
  if (!n) return;
  // Too much for the space they settled in: zoom the whole shape out first, so there is room to give way.
  const needed = prints.reduce((sum, p) => sum + (2 * p.wide + GAP) * (p.up + p.down + GAP), 0) * 1.5;
  const spread = (2 * Math.PI * x.reduce((sum, v, i) => sum + v * v + y[i] * y[i], 0)) / n;
  const grow = spread > 0 ? Math.max(1, Math.sqrt(needed / spread)) : 1;
  for (let i = 0; i < n; i++) {
    x[i] *= grow;
    y[i] *= grow;
  }
  const cw = 2 * Math.max(...prints.map((p) => p.wide)) + GAP;
  const ch = Math.max(...prints.map((p) => p.up + p.down)) + GAP;
  // Two things can only touch from neighboring cells.
  const grid = new Map<string, number[]>();
  const cellOf = (px: number, py: number) => [Math.floor(px / cw), Math.floor(py / ch)];
  const put = (i: number) => {
    const key = cellOf(x[i], y[i]).join();
    const cell = grid.get(key);
    if (cell) cell.push(i);
    else grid.set(key, [i]);
  };
  const near = (px: number, py: number) => {
    const [cx, cy] = cellOf(px, py);
    const found: number[] = [];
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) found.push(...(grid.get(`${cx + ox},${cy + oy}`) ?? []));
    return found;
  };
  /** How far i, standing at (px, py), reaches into j. Both above zero means they overlap. */
  const into = (i: number, px: number, py: number, j: number) => {
    const [a, b] = [prints[i], prints[j]];
    return [a.wide + b.wide + GAP - Math.abs(px - x[j]), Math.min(py + a.down, y[j] + b.down) - Math.max(py - a.up, y[j] - b.up) + GAP];
  };

  // Everyone gives way a little, which keeps the shape.
  for (let round = 0; round < 120; round++) {
    let moved = false;
    grid.clear();
    for (let i = 0; i < n; i++) put(i);
    for (let i = 0; i < n; i++) {
      for (const j of near(x[i], y[i])) {
        if (j <= i) continue;
        const [ox, oy] = into(i, x[i], y[i], j);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (ox < oy) {
          const go = (x[i] < x[j] ? -ox : ox) * 0.5;
          x[i] += go;
          x[j] -= go;
        } else {
          const go = (y[i] < y[j] ? -oy : oy) * 0.5;
          y[i] += go;
          y[j] -= go;
        }
      }
    }
    if (!moved) return;
  }

  // A crowd can still be jammed: set them down one by one, from the middle out, each in the closest free spot.
  grid.clear();
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.hypot(x[a], y[a]) - Math.hypot(x[b], y[b]) || a - b);
  for (const i of order) {
    const [hx, hy] = [x[i], y[i]];
    for (let k = 0; ; k++) {
      const r = 9 * Math.sqrt(k);
      const px = hx + r * Math.cos(k * 2.399963);
      const py = hy + r * Math.sin(k * 2.399963);
      if (near(px, py).some((j) => into(i, px, py, j).every((o) => o > 0))) continue;
      x[i] = px;
      y[i] = py;
      break;
    }
    put(i);
  }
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
