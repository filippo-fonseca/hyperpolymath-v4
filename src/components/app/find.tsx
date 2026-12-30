"use client";

import { AreaGlyph } from "../ui/glyph";
import { useApp } from "./context";
import { To } from "./nav";
import { byDue } from "./tasks";
import { ThoughtRow } from "./thoughts";
import { Grouped } from "./today";

export function Find({ query, onGo }: { query: string; onGo: () => void }) {
  const { data, place } = useApp();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (...text: (string | null | undefined)[]) => {
    const all = text.filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => all.includes(w));
  };
  const areas = data.areas.areas.filter((a) => has(a.name));
  const projects = [...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted].filter((p) => has(p.name, p.description, p.course_code));
  const tasks = [...[...data.openTasks].sort(byDue), ...data.doneTasks].filter((t) => {
    const at = place(t);
    return has(t.title, t.notes, at.project?.name, at.area?.name);
  });
  const thoughts = data.captures.filter((c) => has(c.content));
  const count = areas.length + projects.length + tasks.length + thoughts.length;

  return (
    <>
      <h1>Found {count}</h1>
      <hr />
      {areas.map((a) => (
        <div key={a.id} className="row">
          <AreaGlyph area={a} size={28} />
          <To view={{ k: "area", id: a.id }} onGo={onGo}>
            {a.name}
          </To>
        </div>
      ))}
      {projects.length > 0 && (
        <div style={{ padding: "6px 0" }}>
          {projects.map((p) => (
            <div key={p.id}>
              <To view={{ k: "project", id: p.id }} onGo={onGo}>
                {p.name}
              </To>
              {p.archived_at && <span className="quiet"> (archived)</span>}
            </div>
          ))}
        </div>
      )}
      <Grouped tasks={tasks} />
      {thoughts.length > 0 && <h2>Thoughts</h2>}
      {thoughts.map((c) => (
        <ThoughtRow key={c.id} c={c} />
      ))}
      {count === 0 && <p>No match for &quot;{query}&quot;.</p>}
    </>
  );
}
