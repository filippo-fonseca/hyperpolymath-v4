"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { createAreaAction, createProjectAction } from "@/app/actions/projects";
import { acceptSuggestionAction, dismissSuggestionAction } from "@/app/actions/suggestions";
import { newArea, newProject } from "@/lib/changes";
import type { AreaWithProjects, ProjectWithCounts, Task } from "@/lib/dashboard-types";
import { dueLabel } from "@/lib/format";
import { localDate } from "@/lib/time";
import { AreaGlyph } from "../ui/glyph";
import { Odometer } from "../ui/odometer";
import { WhileAway } from "./away";
import { useApp } from "./context";
import { To, goTo } from "./nav";
import { NewTask, TaskRow, byDue } from "./tasks";
import { NewThought, ThoughtRow } from "./thoughts";

/** Tasks shown under one project on the home page before "and N more". */
const PER_GROUP = 4;

const STARTERS = ["School", "Work", "Health", "Family", "House", "Side projects", "Money"];

export function Home() {
  const { data, place } = useApp();
  const name = data.profile.display_name?.trim();
  const areas = data.areas.areas.filter((a) => !a.archived_at);
  const doneToday = data.doneTasks.filter((t) => t.completed_at && localDate(new Date(t.completed_at), data.tz) === data.today);
  const tasks = [...[...data.openTasks].sort(byDue), ...doneToday];

  const groups = new Map<string, Task[]>();
  for (const t of tasks) {
    const at = place(t);
    const key = at.project ? `p:${at.project.id}` : at.area ? `a:${at.area.id}` : "none";
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const unfiled = groups.get("none") ?? [];
  const looseProjects = data.areas.unsorted.filter((p) => !p.archived_at && p.status !== "done");
  const thoughts = data.captures.filter((c) => !c.project_id && !c.area_id && !data.resurfaced.some((r) => r.id === c.id));
  const heading = name ? `${name.split(/\s+/)[0]}'s Home Page` : "My Home Page";

  return (
    <>
      <div className="head">
        <div>
          <h1>{heading}</h1>
        </div>
        <Odometer count={data.doneCount} />
      </div>
      <hr />

      <WhileAway />
      {data.suggestions.length > 0 && <Suggestions />}

      {areas.length === 0 && looseProjects.length === 0 ? (
        <FirstAreas />
      ) : (
        <div className="tbl areas">
          {areas.map((a) => (
            <AreaCell key={a.id} area={a} groups={groups} />
          ))}
          {(unfiled.length > 0 || looseProjects.length > 0) && (
            <section className="cell">
              <h2>
                <span>
                  <b>Not filed</b>
                  <small>{unfiled.filter((t) => t.status !== "done").length}</small>
                </span>
              </h2>
              <div>
                {looseProjects.map((p) => (
                  <ProjectGroup key={p.id} project={p} tasks={groups.get(`p:${p.id}`) ?? []} />
                ))}
                <Few tasks={unfiled} />
              </div>
            </section>
          )}
        </div>
      )}
      {(areas.length > 0 || looseProjects.length > 0) && <AddRow />}

      {data.resurfaced.length > 0 && (
        <section>
          <h2>Back again</h2>
          {data.resurfaced.map((c) => (
            <ThoughtRow key={c.id} c={c} back />
          ))}
        </section>
      )}

      <section>
        <div className="between">
          <h2>Loose thoughts</h2>
          <To view={{ k: "feed" }}>Open the feed</To>
        </div>
        {thoughts.map((c) => (
          <ThoughtRow key={c.id} c={c} />
        ))}
        <NewThought />
      </section>
    </>
  );
}

function Suggestions() {
  const { data, act } = useApp();
  return (
    <section className="pale" style={{ marginBottom: 12 }}>
      <b>Worth adding?</b>
      {data.suggestions.map((s) => (
        <div key={s.id} className="between" style={{ padding: "4px 0" }}>
          <span style={{ flex: "1 1 240px", minWidth: 0 }}>
            {s.content}
            {s.due_date && <i>, {dueLabel(s.due_date, data.today)}</i>}
            <span className="quiet">
              {" "}
              ({s.bot?.name ?? s.source}
              {s.reason ? `: ${s.reason}` : ""})
            </span>
          </span>
          <span className="row">
            <button type="button" className="btn small strong" onClick={() => void act(() => acceptSuggestionAction(s.id), { op: { type: "drop-suggestion", id: s.id }, sound: "add" })}>
              Yes
            </button>
            <button type="button" className="btn small" onClick={() => void act(() => dismissSuggestionAction(s.id), { op: { type: "drop-suggestion", id: s.id }, sound: "click" })}>
              No
            </button>
          </span>
        </div>
      ))}
    </section>
  );
}

function AreaCell({ area, groups }: { area: AreaWithProjects; groups: Map<string, Task[]> }) {
  const projects = area.projects.filter((p) => !p.archived_at && p.status !== "done");
  const loose = groups.get(`a:${area.id}`) ?? [];
  const open = [...area.projects.flatMap((p) => groups.get(`p:${p.id}`) ?? []), ...loose].filter((t) => t.status !== "done").length;
  return (
    <section className="cell">
      <h2>
        <To view={{ k: "area", id: area.id }}>
          <AreaGlyph area={area} size={28} />
          <b>{area.name}</b>
          <small aria-label={`${open} open`}>{open}</small>
        </To>
      </h2>
      <div>
        {projects.map((p) => (
          <ProjectGroup key={p.id} project={p} tasks={groups.get(`p:${p.id}`) ?? []} />
        ))}
        {loose.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <Few tasks={loose} more={<To view={{ k: "area", id: area.id }}>and {loose.length - PER_GROUP} more</To>} />
          </div>
        )}
        {projects.length === 0 && loose.length === 0 && <p className="quiet">Nothing here yet.</p>}
      </div>
    </section>
  );
}

function ProjectGroup({ project, tasks }: { project: ProjectWithCounts; tasks: Task[] }) {
  return (
    <>
      <h3>
        <To view={{ k: "project", id: project.id }}>{project.name}</To>
        {project.status === "paused" && <span className="quiet"> (paused)</span>}
      </h3>
      <Few tasks={tasks} more={<To view={{ k: "project", id: project.id }}>and {tasks.length - PER_GROUP} more</To>} />
    </>
  );
}

function Few({ tasks, more }: { tasks: Task[]; more?: ReactNode }) {
  const shown = more ? tasks.slice(0, PER_GROUP) : tasks;
  return (
    <>
      {shown.map((t) => (
        <TaskRow key={t.id} task={t} />
      ))}
      {tasks.length > shown.length && more}
    </>
  );
}

function FirstAreas() {
  const { act, data } = useApp();
  const add = (name: string) => {
    const area = newArea(data.userId, name);
    void act(() => createAreaAction({ name }, area.id), { op: { type: "add-area", area }, sound: "add" });
  };
  return (
    <section>
      <p>
        <b>Start with an area.</b> Areas are the big parts of your life. Projects go inside them, and tasks go inside projects. Pick a few, or write your own.
      </p>
      <div className="row" style={{ margin: "10px 0" }}>
        {STARTERS.map((name) => (
          <button key={name} type="button" className="btn" onClick={() => add(name)}>
            {name}
          </button>
        ))}
      </div>
      <AddArea />
      <p style={{ marginTop: 16 }}>
        Or let your agent do it: <To view={{ k: "connect" }}>connect Claude, ChatGPT or another agent</To> and say &quot;set up my areas&quot;.
      </p>
    </section>
  );
}

export function AddArea({ onDone }: { onDone?: () => void }) {
  const { act, data } = useApp();
  const [name, setName] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const area = newArea(data.userId, name.trim());
    setName("");
    if (await act(() => createAreaAction({ name: area.name }, area.id), { op: { type: "add-area", area }, sound: "add" })) onDone?.();
    else setName((now) => now || area.name);
  };
  return (
    <form className="row" onSubmit={submit}>
      <input className="field" aria-label="New area" placeholder="New area" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
      <button className="btn">Add area</button>
    </form>
  );
}

/** New area and new task, side by side under the table. */
function AddRow() {
  const [adding, setAdding] = useState(false);
  return (
    <div className="stack" style={{ paddingTop: 12 }}>
      <NewTask />
      {adding ? (
        <AddArea onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="link" onClick={() => setAdding(true)}>
          New area
        </button>
      )}
    </div>
  );
}

export function NewProject({ area }: { area: string }) {
  const { act, data } = useApp();
  const [name, setName] = useState<string | null>(null);
  if (name === null) {
    return (
      <button type="button" className="link" onClick={() => setName("")}>
        New project
      </button>
    );
  }
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        const project = newProject(data.userId, name.trim(), area);
        const saved = act(() => createProjectAction({ name: project.name, area }, project.id), { op: { type: "add-project", project }, sound: "add" });
        goTo({ k: "project", id: project.id });
        if (!(await saved)) goTo({ k: "area", id: area });
      }}
    >
      <input className="field" aria-label="New project" placeholder="New project" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} autoFocus />
      <button className="btn">Add project</button>
      <button type="button" className="btn" onClick={() => setName(null)}>
        Cancel
      </button>
    </form>
  );
}
