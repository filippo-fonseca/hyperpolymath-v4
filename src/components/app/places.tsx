"use client";

import type { AreaWithProjects, ProjectWithCounts } from "@/lib/dashboard-types";
import { asStatus } from "@/lib/projects";
import { AreaGlyph } from "../ui/glyph";
import { Drop, Select } from "../ui/menu";
import { Board, BoardSwitch, useBoard } from "./board";
import { useApp } from "./context";
import { drop } from "./drag";
import { HabitWeek, NewHabit } from "./habits";
import { NewProject } from "./home";
import { EditText, Prop, VALUE } from "./inline";
import { AreaMore, LookPanel, ProjectMore, statusOptions, useEditArea, useEditProject } from "./more";
import { To } from "./nav";
import { LinkedFrom } from "./people";
import { AreaSelect, DayField } from "./pickers";
import { Pill, ProjectPill } from "./pill";
import { AddButton, AddTask, Finished, NewTask, TaskRow, byDue, finishedToday } from "./tasks";
import { NewThought, ThoughtRow } from "./thoughts";

// The area page and the project page.

/** An area's picture, which opens the ones to choose from. */
export function AreaLook({ area, size }: { area: AreaWithProjects; size?: number }) {
  return (
    <Drop label={`Icon and color of ${area.name}`} title="Icon and color" className="plain" panel={() => <LookPanel area={area} />}>
      <AreaGlyph area={area} size={size} />
    </Drop>
  );
}

export function AreaPage({ id }: { id: string }) {
  const { data } = useApp();
  const area = data.areas.areas.find((a) => a.id === id);
  return area ? <OneArea area={area} /> : <Missing what="area" />;
}

function OneArea({ area }: { area: AreaWithProjects }) {
  const { data, place } = useApp();
  const edit = useEditArea(area);
  const { id } = area;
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
      <div className="head" data-menu="">
        <div>
          <AreaLook area={area} size={54} />
          <EditText as="h1" label="Name" value={area.name} required maxLength={120} plain onSave={(name) => edit({ name })} />
          <AreaMore area={area} />
        </div>
        {area.archived_at && <Pill>Archived</Pill>}
      </div>
      <hr />
      {habits.map((h) => (
        <HabitWeek key={h.id} h={h} />
      ))}
      <div className="big" {...drop("area", id)}>
        {projects.map((p) => (
          <section key={p.id} style={{ padding: "6px 0" }} {...drop("project", p.id)}>
            <h3 data-menu="">
              <ProjectPill project={p} area={id} />
              {p.status === "paused" && <> <Pill>paused</Pill></>} <AddButton project={p} tasks={inside.filter((t) => t.project_id === p.id)} />
              <ProjectMore project={p} area={id} />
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

export function ProjectPage({ id }: { id: string }) {
  const { data } = useApp();
  const area = data.areas.areas.find((a) => a.projects.some((p) => p.id === id)) ?? null;
  const project = area?.projects.find((p) => p.id === id) ?? data.areas.unsorted.find((p) => p.id === id);
  return project ? <OneProject project={project} area={area} /> : <Missing what="project" />;
}

function OneProject({ project, area }: { project: ProjectWithCounts; area: AreaWithProjects | null }) {
  const { data } = useApp();
  const edit = useEditProject(project);
  const { id } = project;
  const board = useBoard(id);
  const tasks = data.openTasks.filter((t) => t.project_id === id).sort(byDue);
  const thoughts = data.captures.filter((c) => c.project_id === id);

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
      <div className="head" data-menu="">
        <div>
          {area && <AreaGlyph area={area} size={54} />}
          <EditText as="h1" label="Name" value={project.name} required maxLength={200} plain onSave={(name) => edit({ name })} />
          <ProjectMore project={project} area={area?.id} />
        </div>
        {project.archived_at && <Pill>Archived</Pill>}
      </div>
      <div className="props">
        <Prop label="Status">
          <Select label="Status" className={VALUE} value={asStatus(project.status)} options={statusOptions} onChange={(status) => void edit({ status })} />
        </Prop>
        <Prop label="Area">
          <AreaSelect className={VALUE} value={project.area_id} onChange={(a) => void edit({ area: a })} />
        </Prop>
        <Prop label="Dates">
          <DayField label="Starts" className={VALUE} empty="Start" value={project.start_date} onChange={(d) => void edit({ start_date: d })} />
          <span className="quiet">to</span>
          <DayField label="Ends" className={VALUE} empty="End" value={project.end_date} onChange={(d) => void edit({ end_date: d })} />
        </Prop>
        {project.is_class && (
          <Prop label="Class">
            <EditText plain className={VALUE} label="Course code" value={project.course_code ?? ""} maxLength={40} onSave={(t) => edit({ course_code: t || null })} />
            <EditText plain className={VALUE} label="Term" value={project.term ?? ""} maxLength={60} onSave={(t) => edit({ term: t || null })} />
          </Prop>
        )}
      </div>
      <EditText multiline label="About" placeholder="What is this project about?" value={project.description ?? ""} source={id} maxLength={20000} onSave={(t) => edit({ description: t || null })} />
      <hr />
      <BoardSwitch id={id} on={board} />
      {board ? (
        <Board project={project} />
      ) : (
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
      )}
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
