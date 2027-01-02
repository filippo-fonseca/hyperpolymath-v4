"use client";

import { useState, type FormEvent } from "react";
import { deleteAreaAction, deleteProjectAction, reorderAreasAction, updateAreaAction, updateProjectAction } from "@/app/actions/projects";
import { AREA_ICONS, NAMED_COLORS, areaIcon, areaTint, type AreaIcon } from "@/lib/area-icons";
import type { AreaWithProjects, ProjectStatus, ProjectWithCounts } from "@/lib/dashboard-types";
import { STATUS_LABELS, STATUSES, asStatus, classLabel, dateRangeLabel } from "@/lib/projects";
import { AreaGlyph, Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { drop } from "./drag";
import { ConfirmButton, Labeled, useHiddenSave } from "./fields";
import { HabitWeek, NewHabit } from "./habits";
import { LinkedFrom } from "./people";
import { Linked, MentionField } from "./mentions";
import { NewProject } from "./home";
import { To, leave } from "./nav";
import { Pill, ProjectPill } from "./pill";
import { AddButton, AddTask, Finished, NewTask, TaskRow, byDue, finishedToday } from "./tasks";
import { NewThought, ThoughtRow } from "./thoughts";

// The area page and the project page.

export function AreaPage({ id }: { id: string }) {
  const { data, place } = useApp();
  const [editing, setEditing] = useState(false);
  const area = data.areas.areas.find((a) => a.id === id);
  if (!area) return <Missing what="area" />;
  const live = area.projects.filter((p) => !p.archived_at);
  const projects = [...live.filter((p) => p.status === "active"), ...live.filter((p) => p.status === "paused")];
  const finished = live.filter((p) => p.status === "done");
  const open = data.openTasks.filter((t) => place(t).area?.id === id).sort(byDue);
  const inside = [...open, ...finishedToday(data).filter((t) => place(t).area?.id === id)];
  const loose = inside.filter((t) => !place(t).project);
  const habits = data.habits.filter((h) => h.area_id === id);
  const thoughts = data.captures.filter((c) => !c.project_id && c.area_id === id);

  return (
    <>
      <div>
        <To view={{ k: "home" }}>Home</To>
      </div>
      <div className="head">
        <div>
          <AreaGlyph area={area} size={54} />
          <h1>{area.name}</h1>
        </div>
        <button type="button" className="link" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          Edit
        </button>
      </div>
      {editing && <AreaEditor area={area} onClose={() => setEditing(false)} />}
      <hr />
      {habits.map((h) => (
        <HabitWeek key={h.id} h={h} />
      ))}
      <div className="big" {...drop("area", id)}>
        {projects.map((p) => (
          <section key={p.id} style={{ padding: "6px 0" }} {...drop("project", p.id)}>
            <h3>
              <ProjectPill project={p} area={id} />
              {p.status === "paused" && <> <Pill>paused</Pill></>} <AddButton project={p} tasks={inside.filter((t) => t.project_id === p.id)} />
            </h3>
            {inside
              .filter((t) => t.project_id === p.id && t.status !== "done")
              .map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            <AddTask project={p} />
            {inside
              .filter((t) => t.project_id === p.id && t.status === "done")
              .map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
          </section>
        ))}
        {loose.length > 0 && (
          <section style={{ padding: "6px 0" }}>
            {projects.length > 0 && <h3>No project</h3>}
            {loose.map((t) => (
              <TaskRow key={t.id} task={t} />
            ))}
          </section>
        )}
        {open.length === 0 && <p className="quiet">No open tasks in {area.name}.</p>}
        <NewTask area={id} />
        <Finished tasks={data.doneTasks.filter((t) => place(t).area?.id === id)} />
      </div>
      <div className="row" style={{ gap: 20, paddingTop: 12 }}>
        <NewProject area={id} />
        <NewHabit area={id} />
      </div>
      {finished.length > 0 && (
        <div className="pills">
          Finished projects
          {finished.map((p) => (
            <ProjectPill key={p.id} project={p} />
          ))}
        </div>
      )}
      <section {...drop("area", id)}>
        <h2>Thoughts</h2>
        {thoughts.map((c) => (
          <ThoughtRow key={c.id} c={c} />
        ))}
        <NewThought place={{ area: id }} />
      </section>
      <LinkedFrom type="area" id={id} />
    </>
  );
}

/** `inList` is for the Areas page, which moves areas itself and stays open after a delete. */
export function AreaEditor({ area, onClose, inList }: { area: AreaWithProjects; onClose: () => void; inList?: boolean }) {
  const { act, data } = useApp();
  const [name, setName] = useState(area.name);
  const [icon, setIcon] = useState<AreaIcon>(areaIcon(area));
  const [color, setColor] = useState<string | null>(area.color);
  const live = data.areas.areas.filter((a) => !a.archived_at);
  const at = live.findIndex((a) => a.id === area.id);

  const gone = () => (inList ? onClose() : leave({ k: "area", id: area.id }));
  const [hidden, hideAndSave] = useHiddenSave(onClose);
  const save = (e: FormEvent) => {
    e.preventDefault();
    const patch = { name: name.trim(), icon, color };
    void hideAndSave(() => act(() => updateAreaAction(area.id, patch), { op: { type: "edit-area", id: area.id, patch } }));
  };
  /** Swap places with the neighbor, renumbering both so ties can't stick. */
  const move = async (by: 1 | -1) => {
    const order = [...live];
    order.splice(at + by, 0, ...order.splice(at, 1));
    const ids = order.map((a) => a.id);
    await act(() => reorderAreasAction(ids), { op: { type: "order-areas", ids }, sound: "click" });
  };
  if (hidden) return null;

  return (
    <form className="editor" onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <Labeled label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus />
      </Labeled>
      <div className="icons" role="group" aria-label="Icon">
        {AREA_ICONS.map((i) => (
          <button key={i} type="button" aria-label={i} aria-pressed={i === icon} onClick={() => setIcon(i)}>
            <Glyph name={i} tint={areaTint({ name, icon: i, color })} />
          </button>
        ))}
      </div>
      <div className="icons" role="group" aria-label="Color" style={{ gap: 8 }}>
        <button type="button" className="btn small" aria-pressed={!color} style={{ width: "auto", height: 30 }} onClick={() => setColor(null)}>
          Icon&apos;s own
        </button>
        {Object.entries(NAMED_COLORS).map(([key, hex]) => (
          <button key={key} type="button" className="swatch" style={{ background: hex }} aria-label={key} aria-pressed={color === key} onClick={() => setColor(key)} />
        ))}
      </div>
      <div className="between">
        <span className="row">
          <button className="btn strong">OK</button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          {!inList && (
            <>
              <button type="button" className="btn" disabled={at <= 0} onClick={() => void move(-1)}>
                Move left
              </button>
              <button type="button" className="btn" disabled={at < 0 || at === live.length - 1} onClick={() => void move(1)}>
                Move right
              </button>
            </>
          )}
        </span>
        <span className="row">
          <button
            type="button"
            className="btn"
            onClick={() => {
              gone();
              void act(() => updateAreaAction(area.id, { archived: !area.archived_at }), { op: { type: "edit-area", id: area.id, patch: { archived_at: area.archived_at ? null : data.nowIso } } });
            }}
          >
            {area.archived_at ? "Bring back" : "Archive"}
          </button>
          <ConfirmButton
            label="Delete"
            ask="Delete it? Its projects and tasks stay, unfiled."
            onYes={() => {
              gone();
              void act(() => deleteAreaAction(area.id), { op: { type: "drop-area", id: area.id }, sound: "remove" });
            }}
          />
        </span>
      </div>
    </form>
  );
}

export function ProjectPage({ id }: { id: string }) {
  const { data } = useApp();
  const [editing, setEditing] = useState(false);
  const area = data.areas.areas.find((a) => a.projects.some((p) => p.id === id)) ?? null;
  const project = area?.projects.find((p) => p.id === id) ?? data.areas.unsorted.find((p) => p.id === id);
  if (!project) return <Missing what="project" />;
  const tasks = data.openTasks.filter((t) => t.project_id === id).sort(byDue);
  const thoughts = data.captures.filter((c) => c.project_id === id);
  const facts = [project.status !== "active" && STATUS_LABELS[asStatus(project.status)], project.archived_at && "Archived", classLabel(project), dateRangeLabel(project)].filter(Boolean);

  return (
    <>
      <div>
        <To view={{ k: "home" }}>Home</To>
        {area && (
          <>
            {" "}
            &gt; <To view={{ k: "area", id: area.id }}>{area.name}</To>
          </>
        )}
      </div>
      <div className="head">
        <div>
          {area && <AreaGlyph area={area} size={54} />}
          <h1>{project.name}</h1>
        </div>
        <button type="button" className="link" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          Edit
        </button>
      </div>
      {facts.length > 0 && (
        <div className="pills">
          {facts.map((f) => (
            <Pill key={String(f)}>{f}</Pill>
          ))}
        </div>
      )}
      {editing && <ProjectEditor project={project} onClose={() => setEditing(false)} />}
      <hr />
      {project.description && (
        <p style={{ whiteSpace: "pre-wrap" }}>
          <Linked text={project.description} source={project.id} />
        </p>
      )}
      <div className="big" {...drop("project", id)}>
        {tasks.map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
        <AddTask project={project} />
        {finishedToday(data)
          .filter((t) => t.project_id === id)
          .map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        <Finished tasks={data.doneTasks.filter((t) => t.project_id === id)} />
      </div>
      <section {...drop("project", id)}>
        <h2>Thoughts</h2>
        {thoughts.map((c) => (
          <ThoughtRow key={c.id} c={c} />
        ))}
        <NewThought place={{ project: id }} />
      </section>
      <LinkedFrom type="project" id={id} />
    </>
  );
}

function ProjectEditor({ project, onClose }: { project: ProjectWithCounts; onClose: () => void }) {
  const { act, data } = useApp();
  const [v, setV] = useState({
    name: project.name,
    area: project.area_id ?? "",
    description: project.description ?? "",
    status: asStatus(project.status) as ProjectStatus,
    start_date: project.start_date ?? "",
    end_date: project.end_date ?? "",
    is_class: project.is_class,
    course_code: project.course_code ?? "",
    term: project.term ?? "",
  });
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((x) => ({ ...x, [k]: value }));

  const [hidden, hideAndSave] = useHiddenSave(onClose);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const area = v.area || null;
    const patch = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      status: v.status,
      start_date: v.start_date || null,
      end_date: v.end_date || null,
      is_class: v.is_class,
      course_code: v.course_code.trim() || null,
      term: v.term.trim() || null,
    };
    void hideAndSave(() =>
      act(() => updateProjectAction(project.id, { ...patch, area }), {
        op: { type: "edit-project", id: project.id, patch: { ...patch, area_id: area } },
        sound: v.status === "done" && project.status !== "done" ? "fanfare" : "save",
      }),
    );
  };
  const back = () => leave({ k: "project", id: project.id });
  if (hidden) return null;

  return (
    <form className="editor" onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <Labeled label="Name">
        <input className="field" value={v.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      </Labeled>
      <Labeled label="About">
        <MentionField multiline rows={3} value={v.description} onValue={(t) => set("description", t)} maxLength={20000} />
      </Labeled>
      <div className="grid">
        <Labeled label="Area">
          <select className="field" value={v.area} onChange={(e) => set("area", e.target.value)}>
            <option value="">None</option>
            {data.areas.areas.filter((a) => !a.archived_at || a.id === v.area).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label="Status">
          <select className="field" value={v.status} onChange={(e) => set("status", e.target.value as ProjectStatus)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label="Starts">
          <input className="field" type="date" value={v.start_date} onChange={(e) => set("start_date", e.target.value)} />
        </Labeled>
        <Labeled label="Ends">
          <input className="field" type="date" value={v.end_date} onChange={(e) => set("end_date", e.target.value)} />
        </Labeled>
      </div>
      <label className="row">
        <input type="checkbox" checked={v.is_class} onChange={(e) => set("is_class", e.target.checked)} />
        This is a class
      </label>
      {v.is_class && (
        <div className="grid">
          <Labeled label="Course code">
            <input className="field" value={v.course_code} onChange={(e) => set("course_code", e.target.value)} maxLength={40} />
          </Labeled>
          <Labeled label="Term">
            <input className="field" value={v.term} onChange={(e) => set("term", e.target.value)} maxLength={60} />
          </Labeled>
        </div>
      )}
      <div className="between">
        <span className="row">
          <button className="btn strong">OK</button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </span>
        <span className="row">
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (!project.archived_at) back();
              void act(() => updateProjectAction(project.id, { archived: !project.archived_at }), {
                op: { type: "edit-project", id: project.id, patch: { archived_at: project.archived_at ? null : data.nowIso } },
              });
            }}
          >
            {project.archived_at ? "Bring back" : "Archive"}
          </button>
          <ConfirmButton
            label="Delete"
            ask="Delete it? Its tasks stay in the area."
            onYes={() => {
              back();
              void act(() => deleteProjectAction(project.id), { op: { type: "drop-project", id: project.id }, sound: "remove" });
            }}
          />
        </span>
      </div>
    </form>
  );
}

export function Missing({ what }: { what: string }) {
  return (
    <>
      <h1>404</h1>
      <hr />
      <p>
        That {what} isn&apos;t here. It may have been deleted. You can undo a delete in the agent window, or go <To view={{ k: "home" }}>Home</To>.
      </p>
    </>
  );
}
