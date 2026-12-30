"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { ICON_PATHS } from "@/lib/area-icons";
import { NODE_KINDS, around, buildGraph, layout, type Box, type GraphNode, type NodeKind } from "@/lib/graph";
import { play } from "@/lib/sounds";
import { Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { KIND } from "./mentions";
import { goTo, hrefOf } from "./nav";

// The knowledge graph: everything you have and what points at what. Drag to
// move around, scroll to zoom, click a thing to open it.

const NAMES: Record<NodeKind, string> = { area: "Areas", project: "Projects", task: "Tasks", person: "People", ref: "Files and emails", thought: "Thoughts", day: "Days and events" };
const SIZE: Record<NodeKind, number> = { area: 34, project: 26, person: 28, ref: 22, task: 13, thought: 18, day: 18 };
/** Closer than this many units across, every task gets its name. */
const CLOSE = 900;

export function MapPage({ at }: { at?: string }) {
  const { data } = useApp();
  const [show, setShow] = useState<ReadonlySet<NodeKind>>(() => new Set(NODE_KINDS));
  const [hover, setHover] = useState<string | null>(null);
  const [view, setView] = useState<Box | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; from: Box; moved: boolean } | null>(null);

  // The layout only runs again when a dot or a line changes, not on every tick.
  const shape = useMemo(() => buildGraph(data, show), [data, show]);
  const mark = JSON.stringify([shape.nodes.map((n) => [n.id, n.label, n.tint]), shape.edges]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `mark` is `shape`, compared by what's in it
  const graph = useMemo(() => layout(shape), [mark]);
  const near = useMemo(() => {
    const m = new Map<string, Set<string>>();
    const put = (a: string, b: string) => m.set(a, (m.get(a) ?? new Set([a])).add(b));
    for (const [a, b] of graph.edges) {
      put(graph.nodes[a].id, graph.nodes[b].id);
      put(graph.nodes[b].id, graph.nodes[a].id);
    }
    return m;
  }, [graph]);

  const middle = at ? graph.nodes.find((n) => n.id === at) : undefined;
  const whole = useMemo(() => {
    if (!middle) return around(graph.nodes);
    const ids = near.get(middle.id) ?? new Set([middle.id]);
    return around(graph.nodes.filter((n) => ids.has(n.id)));
  }, [graph, near, middle]);
  const box = view ?? whole;
  const lit = hover ?? middle?.id ?? null;
  const bright = lit ? (near.get(lit) ?? new Set([lit])) : null;

  const zoom = (by: number, px = 0.5, py = 0.5) =>
    setView((v) => {
      const b = v ?? whole;
      const w = Math.min(Math.max(b.w * by, 160), 12_000);
      const k = w / b.w;
      return { x: b.x + b.w * (1 - k) * px, y: b.y + b.h * (1 - k) * py, w, h: b.h * k };
    });
  const latest = useRef(zoom);
  useEffect(() => {
    latest.current = zoom;
  });
  const empty = graph.nodes.length === 0;
  useEffect(() => {
    // React's own wheel handler can't stop the page from scrolling too.
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      latest.current(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [empty]);

  const move = (e: PointerEvent) => {
    const d = drag.current;
    const el = svg.current;
    if (!d || !el) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (!d.moved && Math.hypot(mx, my) < 5) return;
    if (!d.moved) el.setPointerCapture(e.pointerId);
    d.moved = true;
    const r = el.getBoundingClientRect();
    const scale = Math.max(d.from.w / r.width, d.from.h / r.height);
    setView({ ...d.from, x: d.from.x - mx * scale, y: d.from.y - my * scale });
  };

  const named = (n: GraphNode) => n.kind !== "task" || box.w < CLOSE || graph.nodes.length < 40 || !!bright?.has(n.id);

  return (
    <>
      <div className="head">
        <div>
          <Glyph name="map" tint="#cfe3ff" size={54} />
          <h1>Map</h1>
        </div>
        <span className="row">
          <button type="button" className="btn" aria-label="Zoom in" onClick={() => zoom(0.7)}>
            +
          </button>
          <button type="button" className="btn" aria-label="Zoom out" onClick={() => zoom(1.4)}>
            -
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setView(around(graph.nodes));
            }}
          >
            Show all
          </button>
        </span>
      </div>
      <hr />
      <div className="row kinds" role="group" aria-label="Show">
        {NODE_KINDS.map((k) => (
          <label key={k} className="row">
            <input
              type="checkbox"
              checked={show.has(k)}
              onChange={() => {
                const next = new Set(show);
                if (!next.delete(k)) next.add(k);
                setShow(next);
                setView(null);
              }}
            />
            {NAMES[k]}
          </label>
        ))}
      </div>
      {empty ? (
        <p>Nothing to draw yet. Add an area and a task, and mention someone with @.</p>
      ) : (
        <svg
          ref={svg}
          className="in graph"
          viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
          role="group"
          aria-label={`Map of ${graph.nodes.length} things and ${graph.edges.length} links`}
          onPointerDown={(e) => {
            if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, from: box, moved: false };
          }}
          onPointerMove={move}
          onPointerUp={() => window.setTimeout(() => (drag.current = null), 0)}
          onPointerCancel={() => (drag.current = null)}
        >
          {graph.edges.map(([a, b]) => {
            const [p, q] = [graph.nodes[a], graph.nodes[b]];
            const on = !!lit && (p.id === lit || q.id === lit);
            return <line key={`${p.id}${q.id}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={on ? "on" : bright ? "dim" : undefined} />;
          })}
          {graph.nodes.map((n) => (
            <a
              key={n.id}
              href={hrefOf({ k: n.kind, id: n.open })}
              className={bright && !bright.has(n.id) ? "dim" : undefined}
              draggable={false}
              aria-label={`${KIND[n.kind].word}: ${n.label}`}
              onPointerEnter={() => !drag.current?.moved && setHover(n.id)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(n.id)}
              onBlur={() => setHover(null)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                if (drag.current?.moved) return;
                play("click");
                goTo({ k: n.kind, id: n.open });
              }}
            >
              <Dot n={n} />
              {named(n) && (
                <text x={n.x} y={n.y + SIZE[n.kind] / 2 + 13} fontSize={n.kind === "area" ? 15 : 12} fontWeight={n.kind === "area" || n.id === lit ? 700 : 400}>
                  {n.label.length > 32 ? `${n.label.slice(0, 30)}...` : n.label}
                </text>
              )}
            </a>
          ))}
        </svg>
      )}
      <p className="quiet">Drag to move, scroll to zoom, click to open.</p>
    </>
  );
}

function Dot({ n }: { n: GraphNode }) {
  const size = SIZE[n.kind];
  if (n.kind === "task") return <rect x={n.x - size / 2} y={n.y - size / 2} width={size} height={size} fill="#fff" stroke="#000" strokeWidth={1.5} />;
  const kind = KIND[n.kind];
  return (
    <g transform={`translate(${n.x - size / 2} ${n.y - size / 2}) scale(${size / 32})`} fill={n.tint ?? kind.tint} stroke="#000" strokeWidth={2} strokeLinejoin="round">
      <rect width={32} height={32} fill="transparent" stroke="none" />
      <path d={ICON_PATHS[n.icon ?? kind.icon]} />
    </g>
  );
}
