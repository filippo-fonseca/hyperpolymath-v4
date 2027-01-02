"use client";

import { useState } from "react";
import { reorderAreasAction, updateAreaAction } from "@/app/actions/projects";
import type { AreaWithProjects } from "@/lib/dashboard-types";
import { AreaGlyph, Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { drag, drop } from "./drag";
import { AddArea } from "./home";
import { To } from "./nav";
import { AreaEditor } from "./places";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Every area in one place: add, rename, reorder, archive, delete. */
export function AreasPage() {
  const { data, act, place } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const live = data.areas.areas.filter((a) => !a.archived_at);
  const archived = data.areas.areas.filter((a) => a.archived_at);

  const inside = (a: AreaWithProjects) => {
    const projects = a.projects.filter((p) => !p.archived_at && p.status !== "done").length;
    const tasks = data.openTasks.filter((t) => place(t).area?.id === a.id).length;
    return `${count(projects, "project")}, ${count(tasks, "open task")}`;
  };
  const move = (at: number, by: 1 | -1) => {
    const order = live.map((a) => a.id);
    order.splice(at + by, 0, ...order.splice(at, 1));
    void act(() => reorderAreasAction(order), { op: { type: "order-areas", ids: order }, sound: "click" });
  };

  return (
    <>
      <div className="head">
        <div>
          <Glyph name="pencil" tint="#ffee00" size={54} />
          <h1>Areas</h1>
        </div>
      </div>
      <hr />
      <p>The big parts of your life. This order is the order in the bar at the top. Drag to change it.</p>
      <AddArea />
      {live.length === 0 && <p className="quiet">No areas yet.</p>}
      <ul className="area-list">
        {live.map((a, i) => (
          <li key={a.id} {...drag("area", a.id, a.name)} {...drop("area", a.id)}>
            <div className="between">
              <span className="row">
                <AreaGlyph area={a} />
                <span>
                  <To view={{ k: "area", id: a.id }}>
                    <b>{a.name}</b>
                  </To>
                  <br />
                  <small className="quiet">{inside(a)}</small>
                </span>
              </span>
              <span className="row">
                <button type="button" className="btn small" aria-label={`Move ${a.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  Up
                </button>
                <button type="button" className="btn small" aria-label={`Move ${a.name} down`} disabled={i === live.length - 1} onClick={() => move(i, 1)}>
                  Down
                </button>
                <button type="button" className="btn small strong" aria-label={`Edit ${a.name}`} aria-expanded={editing === a.id} onClick={() => setEditing(editing === a.id ? null : a.id)}>
                  Edit
                </button>
              </span>
            </div>
            {editing === a.id && <AreaEditor area={a} inList onClose={() => setEditing(null)} />}
          </li>
        ))}
      </ul>
      {archived.length > 0 && (
        <section>
          <h2>Archived</h2>
          {archived.map((a) => (
            <div key={a.id} className="between" style={{ padding: "4px 0" }}>
              <span>{a.name}</span>
              <button type="button" className="btn small" aria-label={`Bring back ${a.name}`} onClick={() => void act(() => updateAreaAction(a.id, { archived: false }), { op: { type: "edit-area", id: a.id, patch: { archived_at: null } } })}>
                Bring back
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
