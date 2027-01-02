"use client";

import type { AreaWithProjects } from "@/lib/dashboard-types";
import { useApp } from "./context";
import { drag, drop } from "./drag";
import { AddArea } from "./home";
import { EditText } from "./inline";
import { AreaMore, useEditArea } from "./more";
import { To } from "./nav";
import { AreaLook } from "./places";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Every area in one place, in Settings: add, rename, reorder, archive, delete. */
export function EditAreas() {
  const { data, place } = useApp();
  const live = data.areas.areas.filter((a) => !a.archived_at);

  const inside = (a: AreaWithProjects) => {
    const projects = a.projects.filter((p) => !p.archived_at && p.status !== "done").length;
    const tasks = data.openTasks.filter((t) => place(t).area?.id === a.id).length;
    return `${count(projects, "project")}, ${count(tasks, "open task")}`;
  };
  return (
    <>
      <p>The big parts of your life. Click a name or a picture to change it. Drag to reorder: this is the order in the bar at the top.</p>
      <AddArea />
      {live.length === 0 && <p className="quiet">No areas yet.</p>}
      <ul className="area-list">
        {live.map((a) => (
          <AreaLine key={a.id} area={a} inside={inside(a)} />
        ))}
      </ul>
    </>
  );
}

function AreaLine({ area, inside }: { area: AreaWithProjects; inside: string }) {
  const edit = useEditArea(area);
  return (
    <li data-menu="" {...drag("area", area.id, area.name)} {...drop("area", area.id)}>
      <div className="between">
        <span className="row">
          <AreaLook area={area} />
          <span>
            <EditText as="b" plain label="Name" value={area.name} required maxLength={120} onSave={(name) => edit({ name })} />
            <small className="quiet" style={{ display: "block" }}>
              {inside}
            </small>
          </span>
        </span>
        <span className="row">
          <To view={{ k: "area", id: area.id }} className="btn small">
            Open
          </To>
          <AreaMore area={area} />
        </span>
      </div>
    </li>
  );
}
