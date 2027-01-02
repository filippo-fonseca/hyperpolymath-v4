import type { DashboardData, Task } from "./dashboard-types";
import type { View } from "@/components/app/nav";

// "View source" writes the page you're on as markup: the same areas, projects
// and tasks an agent sees, with the ids it uses.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const attrs = (a: Record<string, string | boolean | null | undefined>) =>
  Object.entries(a)
    .filter(([, v]) => v)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(String(v))}"`))
    .join("");

function taskLine(t: Task, indent: string) {
  const by = t.created_by === "you" ? null : t.created_by;
  return `${indent}<task${attrs({ id: t.id, due: t.due_date, at: t.due_time?.slice(0, 5), done: t.status === "done", by })}>${esc(t.title)}</task>`;
}

export function viewSource(data: DashboardData, view: View): string {
  if (view.k === "feed") {
    const posts = data.captures.map((c) => `<thought${attrs({ id: c.id, at: c.created_at, by: c.source === "you" ? null : c.source })}>${esc(c.content)}</thought>`);
    return posts.join("\n") || "<!-- nothing here yet -->";
  }
  const shown = data.openTasks.filter((t) => (view.k === "today" ? !!t.due_date && t.due_date <= data.today : view.k === "calendar" ? !!t.due_date : true));
  // Home shows every area. Dated views leave out the ones with nothing in them.
  const all = view.k === "home" || view.k === "settings" || view.k === "connect";
  const lines: string[] = [];
  const project = (p: { id: string; name: string }, indent: string) => {
    const tasks = shown.filter((t) => t.project_id === p.id);
    if (!all && view.k !== "area" && view.k !== "project" && !tasks.length) return [];
    return [`${indent}<project${attrs({ id: p.id, name: p.name })}>`, ...tasks.map((t) => taskLine(t, `${indent}  `)), `${indent}</project>`];
  };
  const known = new Set<string>();
  for (const a of data.areas.areas) {
    a.projects.forEach((p) => known.add(p.id));
    if (a.archived_at && !(view.k === "area" && view.id === a.id)) continue;
    if (view.k === "area" && a.id !== view.id) continue;
    if (view.k === "project" && !a.projects.some((p) => p.id === view.id)) continue;
    const projects = a.projects.filter((p) => (view.k === "project" ? p.id === view.id : !p.archived_at));
    const inside = projects.flatMap((p) => project(p, "  "));
    const loose = view.k === "project" ? [] : shown.filter((t) => t.area_id === a.id && !t.project_id).map((t) => taskLine(t, "  "));
    if (!all && !inside.length && !loose.length && view.k !== "area") continue;
    lines.push(`<area${attrs({ id: a.id, name: a.name })}>`, ...inside, ...loose, "</area>", "");
  }
  for (const p of data.areas.unsorted) {
    known.add(p.id);
    if (view.k === "area" || p.archived_at || (view.k === "project" && p.id !== view.id)) continue;
    lines.push(...project(p, ""));
  }
  if (view.k !== "area" && view.k !== "project") {
    lines.push(...shown.filter((t) => !t.area_id && (!t.project_id || !known.has(t.project_id))).map((t) => taskLine(t, "")));
    if (view.k === "home") lines.push(...data.captures.filter((c) => !c.project_id && !c.area_id).map((c) => `<thought${attrs({ id: c.id })}>${esc(c.content)}</thought>`));
  }
  return lines.join("\n").trim() || "<!-- nothing here yet -->";
}
