"use client";

import { useState } from "react";
import { deleteEventAction, createEventAction, updateEventAction } from "@/app/actions/calendar";
import { archiveCaptureAction, convertCaptureAction, deleteCaptureAction, fileCaptureAction, resurfaceCaptureAction } from "@/app/actions/captures";
import { deleteHabitAction, updateHabitAction } from "@/app/actions/habits";
import { deletePersonAction, deleteRefAction, saveRefAction, updatePersonAction } from "@/app/actions/people";
import { copyProjectAction, deleteAreaAction, deleteProjectAction, reorderAreasAction, updateAreaAction, updateProjectAction } from "@/app/actions/projects";
import { completeTaskAction, createTaskAction, deleteTaskAction, reopenTaskAction, setReminderAction, updateTaskAction } from "@/app/actions/tasks";
import { AREA_ICONS, NAMED_COLORS, areaIcon, areaTint } from "@/lib/area-icons";
import { draftTask, newProject, newReminder } from "@/lib/changes";
import type { AreaWithProjects, CalendarEvent, Capture, Habit, Person, ProjectStatus, ProjectWithCounts, Ref, Task } from "@/lib/dashboard-types";
import { PRIORITY_LABELS, dayLabel, describeRepeat, instantLabel, timeLabel } from "@/lib/format";
import { STATUSES, STATUS_LABELS, asStatus } from "@/lib/projects";
import { recurrenceSchema } from "@/lib/recurrence";
import type { Schedule } from "@/lib/schedule";
import { shiftEvent } from "@/lib/shift-event";
import { freshSteps } from "@/lib/steps";
import { addDays, daysBetween, zonedParts, zonedToUtc } from "@/lib/time";
import type { ProjectInput } from "@/server/projects";
import type { TaskInput } from "@/server/tasks";
import { Glyph } from "../ui/glyph";
import { List, More, type Choice } from "../ui/menu";
import { useApp } from "./context";
import { goTo, hrefOf, leave, type View } from "./nav";
import { AreaPanel, DayPanel, PlacePanel, RepeatPanel, TimePanel, placeIds, placeValue, priorityChoices } from "./pickers";

// What you can do with each kind of thing. The same menu opens from its "..."
// and from a right-click on its row (the nearest element with data-menu).

// Shared pieces ------------------------------------------------------------

const open = (view: View): Choice[] => [
  { label: "Open", run: () => goTo(view) },
  { label: "Open in a new tab", run: () => void window.open(hrefOf(view), "_blank", "noopener") },
];

/** Asks once more, in the same window. */
const sure = (label: string, ask: string, yes: () => void): Choice => ({
  label,
  danger: true,
  panel: (close) => (
    <div className="picker">
      <p>{ask}</p>
      <div className="quick">
        <button type="button" className="btn strong" onClick={() => (close(), yes())}>
          {label}
        </button>
        <button type="button" className="btn" data-first onClick={close}>
          Keep
        </button>
      </div>
    </div>
  ),
});

const rename = (name: string, save: (name: string) => unknown, maxLength: number): Choice => ({
  label: "Rename",
  panel: (close) => <RenamePanel name={name} maxLength={maxLength} save={save} close={close} />,
});

function RenamePanel({ name, maxLength, save, close }: { name: string; maxLength: number; save: (name: string) => unknown; close: () => void }) {
  const [text, setText] = useState(name);
  const done = () => {
    const next = text.trim();
    close();
    if (next && next !== name) save(next);
  };
  return (
    <div className="picker">
      <input
        data-first
        className="field"
        aria-label="New name"
        value={text}
        maxLength={maxLength}
        autoComplete="off"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          done();
        }}
      />
      <button type="button" className="btn strong" onClick={done}>
        OK
      </button>
    </div>
  );
}

const sub = (items: Choice[]) => {
  const panel = (close: () => void) => <List items={items} close={close} find={false} />;
  return panel;
};

// Tasks --------------------------------------------------------------------

/** Save a change to a task, shown before the server has it. */
export function useEditTask(task: Task) {
  const { act } = useApp();
  return (input: TaskInput) => {
    const { project, area, recurrence, ...rest } = input;
    const patch: Partial<Task> = {
      ...rest,
      ...(project !== undefined || area !== undefined ? { project_id: project ?? null, area_id: project ? null : (area ?? null) } : {}),
      ...(recurrence !== undefined ? { recurrence: recurrence as Task["recurrence"] } : {}),
    };
    return act(() => updateTaskAction(task.id, input), { op: { type: "edit", id: task.id, patch } });
  };
}

export const repeatRule = (t: Task) => recurrenceSchema.safeParse(t.recurrence).data ?? null;

/** Take the day away and the time goes too. */
export const dueInput = (date: string | null): TaskInput => (date ? { due_date: date } : { due_date: null, due_time: null });

/** Repeats need a day to count from. */
export const repeatInput = (task: Task, rule: ReturnType<typeof repeatRule>, today: string): TaskInput => (rule ? { recurrence: rule, due_date: task.due_date ?? today } : { recurrence: null });

export function TaskMore({ task }: { task: Task }) {
  const { act, data, nowMs, place } = useApp();
  const edit = useEditTask(task);
  const done = task.status === "done";
  const rule = repeatRule(task);
  const at = place(task);
  const gone = () => {
    leave({ k: "task", id: task.id });
    void act(() => deleteTaskAction(task.id), { op: { type: "drop", id: task.id }, sound: "remove" });
  };
  const copy = () => {
    const input = { title: task.title, notes: task.notes, project: task.project_id, area: task.project_id ? null : task.area_id, due_date: task.due_date, due_time: task.due_time, priority: task.priority, recurrence: rule };
    void act(() => createTaskAction(input), { op: { type: "add-tasks", tasks: [draftTask(data.userId, input)] }, sound: "add" });
  };
  const remind = (date: string, time: string) => {
    const schedule: Schedule = { type: "once", date, time };
    const reminder = newReminder(data.userId, { task, message: null, schedule }, data.tz);
    void act(() => setReminderAction({ task_id: task.id, schedule }, reminder.id), { op: { type: "add-reminder", reminder }, sound: "add" });
  };
  const now = zonedParts(new Date(nowMs), data.tz);
  const soon = zonedParts(new Date(nowMs + 3_600_000), data.tz);
  const dueAt = task.due_time?.slice(0, 5) ?? "09:00";
  const reminders: Choice[] = [
    { label: "In an hour", detail: timeLabel(soon.time) ?? undefined, run: () => remind(soon.date, soon.time) },
    ...(now.time < "17:30" ? [{ label: "This evening", detail: "6pm", run: () => remind(now.date, "18:00") }] : []),
    { label: "Tomorrow morning", detail: "9am", run: () => remind(addDays(data.today, 1), "09:00") },
    ...(task.due_date && `${task.due_date} ${dueAt}` > `${now.date} ${now.time}` ? [{ label: "When it is due", detail: `${dayLabel(task.due_date, data.today)} ${timeLabel(dueAt)}`, run: () => remind(task.due_date!, dueAt) }] : []),
    { label: "Pick a day", detail: "9am", panel: (close) => <DayPanel value={null} min={addDays(data.today, 1)} close={close} onPick={(d) => d && remind(d, "09:00")} /> },
  ];

  return (
    <More
      name={task.title}
      items={[
        { label: done ? "Not done yet" : "Done", run: () => void (done ? act(() => reopenTaskAction(task.id), { op: { type: "reopen", id: task.id }, sound: "undo" }) : act(() => completeTaskAction(task.id), { op: { type: "done", id: task.id }, sound: "done" })) },
        !done && { label: task.status === "doing" ? "Not doing it now" : "Doing it now", run: () => void edit({ status: task.status === "doing" ? "todo" : "doing" }) },
        ...open({ k: "task", id: task.id }),
        { label: "Move to", detail: at.project?.name ?? at.area?.name, panel: (close) => <PlacePanel value={placeValue(task)} close={close} onPick={(v) => void edit(placeIds(v))} /> },
        !done && { label: "Due", detail: task.due_date ? dayLabel(task.due_date, data.today) : undefined, panel: (close) => <DayPanel value={task.due_date} close={close} onPick={(d) => void edit(dueInput(d))} /> },
        !done && !!task.due_date && { label: "Time", detail: timeLabel(task.due_time) ?? undefined, panel: (close) => <TimePanel value={task.due_time?.slice(0, 5) ?? null} close={close} onPick={(t) => void edit({ due_time: t })} /> },
        !done && { label: "Priority", detail: task.priority ? PRIORITY_LABELS[task.priority] : undefined, panel: sub(priorityChoices(task.priority, (priority) => void edit({ priority }))) },
        !done && { label: "Repeat", detail: rule ? describeRepeat({ ...rule, month_day: undefined }) : undefined, panel: (close) => <RepeatPanel value={rule} close={close} onPick={(r) => void edit(repeatInput(task, r, data.today))} /> },
        !done && { label: "Remind me", panel: sub(reminders) },
        { label: "Duplicate", run: copy },
        // Undo brings it back, so one click is enough.
        { label: "Delete", danger: true, run: gone },
      ]}
    />
  );
}

// Projects and areas -------------------------------------------------------

export function useEditProject(project: ProjectWithCounts) {
  const { act } = useApp();
  return (input: ProjectInput) => {
    const { area, ...rest } = input;
    const patch: Partial<ProjectWithCounts> = { ...rest, ...(area !== undefined ? { area_id: area } : {}) };
    return act(() => updateProjectAction(project.id, input), { op: { type: "edit-project", id: project.id, patch }, sound: input.status === "done" ? "fanfare" : "save" });
  };
}

export const statusOptions = STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }));

export function ProjectMore({ project, area }: { project: ProjectWithCounts; area?: string | null }) {
  const { act, data } = useApp();
  const edit = useEditProject(project);
  const status: ProjectStatus = asStatus(project.status);
  const home = data.areas.areas.find((a) => a.id === (area ?? project.area_id));
  const away = !!project.archived_at;
  const copy = async () => {
    const { area_id, description, is_class, course_code, term } = project;
    const next = { ...newProject(data.userId, `${project.name.slice(0, 110)} copy`, area_id), description, is_class, course_code, term };
    const tasks = [...data.openTasks, ...data.doneTasks].filter((t) => t.project_id === project.id).map((t) => ({ ...draftTask(data.userId, { title: t.title, notes: freshSteps(t.notes), priority: t.priority, project: next.id }), position: t.position }));
    const saved = act(() => copyProjectAction(project.id, next.id), { op: { type: "add-project", project: next, tasks }, sound: "add" });
    goTo({ k: "project", id: next.id });
    if (!(await saved)) goTo({ k: "project", id: project.id });
  };
  return (
    <More
      name={project.name}
      items={[
        ...open({ k: "project", id: project.id }),
        rename(project.name, (name) => edit({ name }), 200),
        { label: "Move to", detail: home?.name, panel: (close) => <AreaPanel value={project.area_id} close={close} onPick={(a) => void edit({ area: a })} /> },
        { label: "Status", detail: STATUS_LABELS[status], panel: sub(statusOptions.map((o) => ({ label: o.label, on: o.value === status, run: () => void (o.value !== status && edit({ status: o.value })) }))) },
        { label: "Copy with its tasks", run: () => void copy() },
        { label: project.is_class ? "Not a class" : "It is a class", run: () => void edit({ is_class: !project.is_class }) },
        {
          label: away ? "Bring back" : "Archive",
          run: () => {
            if (!away) leave({ k: "project", id: project.id });
            void act(() => updateProjectAction(project.id, { archived: !away }), { op: { type: "edit-project", id: project.id, patch: { archived_at: away ? null : data.nowIso } } });
          },
        },
        sure("Delete", "Delete this project? Its tasks stay in the area.", () => {
          leave({ k: "project", id: project.id });
          void act(() => deleteProjectAction(project.id), { op: { type: "drop-project", id: project.id }, sound: "remove" });
        }),
      ]}
    />
  );
}

export function useEditArea(area: AreaWithProjects) {
  const { act } = useApp();
  return (patch: { name?: string; icon?: AreaWithProjects["icon"]; color?: string | null }) =>
    act(() => updateAreaAction(area.id, patch as Parameters<typeof updateAreaAction>[1]), { op: { type: "edit-area", id: area.id, patch: patch as Partial<AreaWithProjects> } });
}

/** An area's picture and color. It stays open, so you can try a few. */
export function LookPanel({ area }: { area: AreaWithProjects }) {
  const edit = useEditArea(area);
  const icon = areaIcon(area);
  return (
    <div className="picker look">
      <div className="icons" role="group" aria-label="Icon">
        {AREA_ICONS.map((i) => (
          <button key={i} type="button" aria-label={i} aria-pressed={i === icon} onClick={() => i !== icon && void edit({ icon: i })}>
            <Glyph name={i} size={30} tint={areaTint({ name: area.name, icon: i, color: area.color })} />
          </button>
        ))}
      </div>
      <div className="icons" role="group" aria-label="Color">
        {Object.entries(NAMED_COLORS).map(([key, hex]) => (
          <button key={key} type="button" className="swatch" style={{ background: hex }} aria-label={key} aria-pressed={area.color === key} onClick={() => void edit({ color: key })} />
        ))}
      </div>
      {area.color && (
        <button type="button" className="btn small" onClick={() => void edit({ color: null })}>
          The icon&apos;s own color
        </button>
      )}
    </div>
  );
}

export function AreaMore({ area }: { area: AreaWithProjects }) {
  const { act, data } = useApp();
  const edit = useEditArea(area);
  const live = data.areas.areas.filter((a) => !a.archived_at).map((a) => a.id);
  const at = live.indexOf(area.id);
  const away = !!area.archived_at;
  const move = (by: 1 | -1) => () => {
    const ids = [...live];
    ids.splice(at + by, 0, ...ids.splice(at, 1));
    void act(() => reorderAreasAction(ids), { op: { type: "order-areas", ids }, sound: "click" });
  };
  return (
    <More
      name={area.name}
      items={[
        ...open({ k: "area", id: area.id }),
        rename(area.name, (name) => edit({ name }), 120),
        { label: "Icon and color", panel: () => <LookPanel area={area} /> },
        at > 0 && { label: "Move earlier", run: move(-1) },
        at >= 0 && at < live.length - 1 && { label: "Move later", run: move(1) },
        {
          label: away ? "Bring back" : "Archive",
          run: () => {
            if (!away) leave({ k: "area", id: area.id });
            void act(() => updateAreaAction(area.id, { archived: !away }), { op: { type: "edit-area", id: area.id, patch: { archived_at: away ? null : data.nowIso } } });
          },
        },
        sure("Delete", "Delete this area? Its projects and tasks stay, unfiled.", () => {
          leave({ k: "area", id: area.id });
          void act(() => deleteAreaAction(area.id), { op: { type: "drop-area", id: area.id }, sound: "remove" });
        }),
      ]}
    />
  );
}

// Thoughts -----------------------------------------------------------------

/** When a thought shows up again. */
export function useComeBack(c: Capture): Choice[] {
  const { act, data } = useApp();
  const set = (schedule: Schedule | null, next: string | null, start?: string) =>
    void act(() => resurfaceCaptureAction(c.id, schedule, start), { op: { type: "edit-capture", id: c.id, patch: { resurface_next_at: next } } });
  const morning = (date: string) => zonedToUtc(date, "09:00", data.tz).toISOString();
  const on = (date: string) => () => set({ type: "once", date, time: "09:00" }, morning(date));
  const week = addDays(data.today, 7);
  return [
    { label: "Tomorrow", run: on(addDays(data.today, 1)) },
    { label: "In a week", run: on(week) },
    { label: "In a month", run: on(addDays(data.today, 30)) },
    { label: "Every week", run: () => set({ type: "interval", every_minutes: 7 * 24 * 60 }, morning(week), morning(week)) },
    { label: "Pick a day", panel: (close) => <DayPanel value={null} min={addDays(data.today, 1)} close={close} onPick={(d) => d && on(d)()} /> },
    ...(c.resurface_next_at ? [{ label: "Never", run: () => set(null, null) }] : []),
  ];
}

export function useFileThought(c: Capture) {
  const { act } = useApp();
  return (v: string) => {
    const { project, area } = placeIds(v);
    return act(() => fileCaptureAction(c.id, { project, area }), { op: { type: "edit-capture", id: c.id, patch: { project_id: project, area_id: area } } });
  };
}

/** Turn a thought into a task that lives in the same place. */
export function useMakeTask(c: Capture) {
  const { act, data } = useApp();
  return () => {
    leave({ k: "thought", id: c.id });
    const task = draftTask(data.userId, { title: c.content.split("\n")[0].slice(0, 200), project: c.project_id, area: c.area_id }, new Date(data.nowIso));
    void act(() => convertCaptureAction(c.id), { op: { type: "capture-to-task", id: c.id, task }, sound: "add" });
  };
}

export function ThoughtMore({ c, onEdit }: { c: Capture; onEdit?: () => void }) {
  const { act, data, place } = useApp();
  const file = useFileThought(c);
  const makeTask = useMakeTask(c);
  const back = useComeBack(c);
  const at = place(c);
  const away = (run: Parameters<typeof act>[0], sound: "remove" | "save") => {
    leave({ k: "thought", id: c.id });
    void act(run, { op: { type: "drop-capture", id: c.id }, sound });
  };
  return (
    <More
      name={c.content.split("\n")[0].slice(0, 60)}
      items={[
        ...open({ k: "thought", id: c.id }),
        !!onEdit && { label: "Edit", run: onEdit },
        { label: "Move to", detail: at.project?.name ?? at.area?.name, panel: (close) => <PlacePanel value={placeValue(c)} close={close} onPick={(v) => void file(v)} /> },
        { label: "Make it a task", run: makeTask },
        { label: "Bring it back", detail: c.resurface_next_at ? instantLabel(c.resurface_next_at, data.tz, data.today) : undefined, panel: sub(back) },
        { label: "Copy the words", run: () => void navigator.clipboard.writeText(c.content) },
        { label: "Archive", run: () => away(() => archiveCaptureAction(c.id), "save") },
        { label: "Delete", danger: true, run: () => away(() => deleteCaptureAction(c.id), "remove") },
      ]}
    />
  );
}

// People, files and habits -------------------------------------------------

export function useEditPerson(person: Person) {
  const { act } = useApp();
  return (patch: { name?: string; email?: string | null; notes?: string | null }) => act(() => updatePersonAction(person.id, patch), { op: { type: "edit-person", id: person.id, patch } });
}

export function PersonMore({ person }: { person: Person }) {
  const { act, data } = useApp();
  const edit = useEditPerson(person);
  const away = !!person.archived_at;
  return (
    <More
      name={person.name}
      items={[
        ...open({ k: "person", id: person.id }),
        rename(person.name, (name) => edit({ name }), 120),
        !!person.email && { label: "Write an email", run: () => void window.open(`mailto:${person.email}`, "_self") },
        { label: "See it on the map", run: () => goTo({ k: "map", id: person.id }) },
        { label: away ? "Bring back" : "Archive", run: () => void act(() => updatePersonAction(person.id, { archived: !away }), { op: { type: "edit-person", id: person.id, patch: { archived_at: away ? null : data.nowIso } } }) },
        sure("Delete", "Delete them? What you wrote stays.", () => {
          leave({ k: "person", id: person.id });
          void act(() => deletePersonAction(person.id), { op: { type: "drop-item", list: "people", id: person.id }, sound: "remove" });
        }),
      ]}
    />
  );
}

/** Saving the same address again under another title is how a file is renamed. */
export function useRenameRef(r: Ref) {
  const { act } = useApp();
  return (title: string) => act(() => saveRefAction({ title, url: r.url, kind: r.kind as "doc" | "email" | "link", detail: r.detail }));
}

export function RefMore({ r }: { r: Ref }) {
  const { act } = useApp();
  return (
    <More
      name={r.title}
      items={[
        { label: "Open it", run: () => void window.open(r.url, "_blank", "noopener") },
        rename(r.title, useRenameRef(r), 300),
        { label: "Copy its address", run: () => void navigator.clipboard.writeText(r.url) },
        {
          label: "Forget it",
          danger: true,
          run: () => {
            leave({ k: "ref", id: r.id });
            void act(() => deleteRefAction(r.id), { op: { type: "drop-item", list: "refs", id: r.id }, sound: "remove" });
          },
        },
      ]}
    />
  );
}

export function HabitMore({ h, onEdit }: { h: Habit; onEdit: () => void }) {
  const { act, data } = useApp();
  const edit = (input: { name?: string; area?: string | null }, patch: Partial<Habit>) => act(() => updateHabitAction(h.id, input), { op: { type: "edit-habit", id: h.id, patch } });
  return (
    <More
      name={h.name}
      items={[
        { label: "Edit", run: onEdit },
        rename(h.name, (name) => edit({ name }, { name }), 120),
        { label: "Move to", detail: data.areas.areas.find((a) => a.id === h.area_id)?.name, panel: (close) => <AreaPanel value={h.area_id} close={close} onPick={(area) => void edit({ area }, { area_id: area })} /> },
        sure("Delete", "Delete this habit?", () => void act(() => deleteHabitAction(h.id), { op: { type: "drop-item", list: "habits", id: h.id }, sound: "remove" })),
      ]}
    />
  );
}

// Events -------------------------------------------------------------------

/** `date` is the day it is shown on. `onMove` shows the move before Google has it. */
export function EventMore({ e, date, onEdit, onMove, onChanged }: { e: CalendarEvent; date: string; onEdit?: () => void; onMove?: (to: string) => void; onChanged?: () => void }) {
  const { act, data } = useApp();
  const save = async (run: Parameters<typeof act>[0], sound: "save" | "add" | "remove") => {
    if (await act(run, { sound })) onChanged?.();
  };
  const move = (to: string) => (onMove ? onMove(to) : void save(() => updateEventAction(e.id, shiftEvent(e, daysBetween(date, to), data.tz).patch), "save"));
  const time = e.all_day ? null : zonedParts(new Date(e.start), data.tz).time;
  const minutes = Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60_000);
  const copy = (to: string) => void save(() => createEventAction({ title: e.title, date: to, start_time: time, duration_minutes: time ? minutes : undefined }), "add");
  const task = () => {
    const input = { title: e.title, due_date: date, due_time: time };
    void act(() => createTaskAction(input), { op: { type: "add-tasks", tasks: [draftTask(data.userId, input)] }, sound: "add" });
  };
  return (
    <More
      name={e.title}
      items={[
        !!onEdit && { label: "Edit", run: onEdit },
        { label: "Move to another day", panel: (close) => <DayPanel value={date} none={null} close={close} onPick={(d) => d && move(d)} /> },
        { label: "Copy to another day", panel: (close) => <DayPanel value={null} close={close} onPick={(d) => d && copy(d)} /> },
        { label: "Make a task for it", run: task },
        !!e.link && { label: "Open in Google Calendar", run: () => void window.open(e.link!, "_blank", "noopener") },
        sure("Delete", "Delete it from your calendar?", () => void save(() => deleteEventAction(e.id), "remove")),
      ]}
    />
  );
}

