"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { createAreaAction, createProjectAction } from "@/app/actions/projects";
import { acceptSuggestionAction, dismissSuggestionAction } from "@/app/actions/suggestions";
import { newArea, newProject } from "@/lib/changes";
import type { AreaWithProjects, ProjectWithCounts, Task } from "@/lib/dashboard-types";
import { HOME_PARTS, homeHidden, showPart, watchHome, type HomePart } from "@/lib/home-view";
import { play } from "@/lib/sounds";
import { AreaGlyph } from "../ui/glyph";
import { Odometer } from "../ui/odometer";
import { WhileAway } from "./away";
import { useApp } from "./context";
import { drag, drop } from "./drag";
import { AreaMore, ProjectMore } from "./more";
import { To, goTo } from "./nav";
import { DuePill, Pill, ProjectPill } from "./pill";
import { AddButton, AddTask, NewTask, TaskRow, byDue, finishedToday } from "./tasks";
import { NewThought, ThoughtRow } from "./thoughts";

const STARTERS = ["School", "Work", "Health", "Family", "House", "Side projects", "Money"];

type Shown = Record<HomePart, boolean>;

function useShown(): Shown {
  const hidden = useSyncExternalStore(watchHome, homeHidden, () => "").split(",");
  return { projects: !hidden.includes("projects"), tasks: !hidden.includes("tasks"), finished: !hidden.includes("finished") };
}

const PART_LABELS: Record<HomePart, string> = { projects: "Projects", tasks: "Tasks", finished: "Finished today" };

/** How much the home page shows. With everything off, it is just your areas. */
function Show({ show }: { show: Shown }) {
  return (
    <div className="pills" role="group" aria-label="Show on this page">
      Show
      {HOME_PARTS.map((part) => (
        <label key={part} className="pill toggle">
          <input
            type="checkbox"
            checked={show[part] && (part !== "finished" || show.tasks)}
            disabled={part === "finished" && !show.tasks}
            onChange={(e) => {
              play("click");
              showPart(part, e.target.checked);
            }}
          />
          {PART_LABELS[part]}
        </label>
      ))}
    </div>
  );
}

export function Home() {
  const { data, place } = useApp();
  const name = data.profile.display_name?.trim();
  const areas = data.areas.areas.filter((a) => !a.archived_at);
  const show = useShown();
  const tasks = show.tasks ? [...[...data.openTasks].sort(byDue), ...(show.finished ? finishedToday(data) : [])] : [];

  const groups = new Map<string, Task[]>();
  for (const t of tasks) {
    const at = place(t);
    const key = at.project ? `p:${at.project.id}` : at.area ? `a:${at.area.id}` : "none";
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const openIn = (area: string | null) => data.openTasks.filter((t) => (place(t).area?.id ?? null) === area);
  const unfiled = groups.get("none") ?? [];
  const unfiledOpen = openIn(null).filter((t) => !place(t).project).length;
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
        <>
          <Show show={show} />
          <div className="tbl areas">
            {areas.map((a) => (
              <AreaCell key={a.id} area={a} groups={groups} open={openIn(a.id).length} show={show} />
            ))}
            {(unfiled.length > 0 || unfiledOpen > 0 || looseProjects.length > 0) && (
              <section className="cell" {...drop("none")}>
                <h2>
                  <span>
                    <b>Not filed</b>
                    <small aria-label={`${unfiledOpen} open`}>{unfiledOpen}</small>
                  </span>
                </h2>
                <CellBody projects={looseProjects} loose={unfiled} groups={groups} show={show} />
              </section>
            )}
          </div>
        </>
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

      <section {...drop("none")}>
        <div className="between">
          <h2>Loose thoughts</h2>
          <To view={{ k: "feed" }}>Open the feed</To>
        </div>
        <div className="scrolls">
          {thoughts.map((c) => (
            <ThoughtRow key={c.id} c={c} />
          ))}
        </div>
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
            {s.due_date && <> <DuePill date={s.due_date} /></>}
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

function AreaCell({ area, groups, open, show }: { area: AreaWithProjects; groups: Map<string, Task[]>; open: number; show: Shown }) {
  const projects = area.projects.filter((p) => !p.archived_at && p.status !== "done");
  return (
    <section className="cell" {...drop("area", area.id, true)}>
      <h2 data-menu="" {...drag("area", area.id, area.name)}>
        <To view={{ k: "area", id: area.id }}>
          <AreaGlyph area={area} size={28} />
          <b>{area.name}</b>
          <small aria-label={`${open} open`}>{open}</small>
        </To>
        <AreaMore area={area} />
      </h2>
      <CellBody projects={projects} loose={groups.get(`a:${area.id}`) ?? []} groups={groups} show={show} empty={open === 0} />
    </section>
  );
}

/** What is inside a box: tasks under their projects, one list of tasks, project names alone, or nothing. */
function CellBody({ projects, loose, groups, show, empty }: { projects: ProjectWithCounts[]; loose: Task[]; groups: Map<string, Task[]>; show: Shown; empty?: boolean }) {
  const { data } = useApp();
  if (!show.projects && !show.tasks) return null;
  const inside = (p: ProjectWithCounts) => groups.get(`p:${p.id}`) ?? [];
  const rows = (tasks: Task[]) => tasks.map((t) => <TaskRow key={t.id} task={t} />);
  const all = [...projects.flatMap(inside), ...loose];
  // Without project names, the tasks are one list: what is due first, then what is done.
  if (!show.projects) {
    const sorted = [...all.filter((t) => t.status !== "done").sort(byDue), ...all.filter((t) => t.status === "done")];
    return <div style={{ paddingTop: 6 }}>{sorted.length ? rows(sorted) : <p className="quiet">No open tasks.</p>}</div>;
  }
  return (
    <div>
      {projects.map((p) => (
        <section key={p.id} {...drop("project", p.id)}>
          <h3 data-menu="">
            <ProjectPill project={p} area={p.area_id} />
            {p.status === "paused" && <> <Pill>paused</Pill></>}
            {show.tasks && <> <AddButton project={p} tasks={inside(p)} /></>}
            {!show.tasks && <> <span className="quiet">{data.openTasks.filter((t) => t.project_id === p.id).length} open</span></>}
            <ProjectMore project={p} />
          </h3>
          {rows(inside(p).filter((t) => t.status !== "done"))}
          {show.tasks && <AddTask project={p} />}
          {rows(inside(p).filter((t) => t.status === "done"))}
        </section>
      ))}
      {loose.length > 0 && <div style={{ marginTop: 8 }}>{rows(loose)}</div>}
      {projects.length === 0 && loose.length === 0 && <p className="quiet">{empty ? "Nothing here yet." : "No projects."}</p>}
    </div>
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
