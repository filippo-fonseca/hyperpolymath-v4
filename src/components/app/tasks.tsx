"use client";

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { completeTaskAction, createTaskAction, deleteTaskAction, reopenTaskAction, updateTaskAction } from "@/app/actions/tasks";
import { draftTask, isDraft } from "@/lib/changes";
import type { DashboardData, Task } from "@/lib/dashboard-types";
import { PRIORITY_LABELS } from "@/lib/format";
import { parseQuickAdd } from "@/lib/quick-add";
import { recurrenceSchema, type Recurrence } from "@/lib/recurrence";
import { localDate } from "@/lib/time";
import { useApp } from "./context";
import { Labeled, OneLine, PlaceSelect, placeIds, placeValue } from "./fields";
import { Linked, MentionField, Openable } from "./mentions";
import { leave } from "./nav";
import { DuePill } from "./pill";
import { TaskReminders } from "./reminders";

const NO_DATE = "9999";
const DAY_MS = 24 * 3_600_000;
/** More tasks than this can push the empty line out of sight. */
const LONG = 5;

/** Soonest first, then by importance, then oldest. */
export function byDue(a: Task, b: Task) {
  const when = (t: Task) => `${t.due_date ?? NO_DATE} ${t.due_time ?? "99"}`;
  return when(a).localeCompare(when(b)) || b.priority - a.priority || a.created_at.localeCompare(b.created_at);
}

/** What you finished today, in your timezone. Older finished tasks fold away or drop off. */
export const finishedToday = (data: DashboardData) => data.doneTasks.filter((t) => t.completed_at && localDate(new Date(t.completed_at), data.tz) === data.today);

export const isMine = (t: { created_by: string }) => t.created_by === "you";

export function TaskRow({ task, startOpen = false }: { task: Task; startOpen?: boolean }) {
  const { data, act, nowMs } = useApp();
  const [open, setOpen] = useState(startOpen);
  const done = task.status === "done";
  const draft = isDraft(task);
  // Who added it matters while it is news.
  const fresh = !isMine(task) && nowMs - Date.parse(task.created_at) < DAY_MS;

  const toggle = () => {
    if (done) return void act(() => reopenTaskAction(task.id), { op: { type: "reopen", id: task.id }, sound: "undo" });
    const lastToday = !!task.due_date && task.due_date <= data.today && data.openTasks.filter((t) => t.due_date && t.due_date <= data.today).length === 1;
    void act(() => completeTaskAction(task.id), { op: { type: "done", id: task.id }, sound: lastToday ? "fanfare" : "done" });
  };

  return (
    <>
      <div className={`task${done ? " done" : ""}`}>
        <input type="checkbox" checked={done} disabled={draft} onChange={toggle} aria-label={`${done ? "Reopen" : "Finish"}: ${task.title}`} />
        <span className="name">
          {draft ? (
            <>
              <Linked text={task.title} /> <span className="quiet">(saving)</span>
            </>
          ) : (
            <Openable
              text={task.title}
              source={task.id}
              open={open}
              onToggle={() => setOpen(!open)}
              lead={task.priority === 3 && !done && <><span className="pill late at-pill" role="img" aria-label="High priority">!</span> </>}
            />
          )}{" "}
          {fresh && <span className="pill bot">{task.created_by}</span>}
        </span>
        {!done && task.due_date && <DuePill date={task.due_date} time={task.due_time} />}
      </div>
      {open && <TaskEditor task={task} onClose={() => setOpen(false)} />}
    </>
  );
}

type Repeat = "" | "daily" | "weekdays" | "weekly" | "monthly" | "custom";

function repeatOf(raw: unknown): Repeat {
  const r = recurrenceSchema.safeParse(raw).data;
  if (!r) return "";
  if (r.freq === "weekly" && r.interval === 1 && r.days?.join() === "1,2,3,4,5") return "weekdays";
  if (r.interval !== 1 || (r.freq === "weekly" && (r.days?.length ?? 0) > 1)) return "custom";
  return r.freq;
}

const RULES: Record<Exclude<Repeat, "" | "custom">, Recurrence> = {
  daily: { freq: "daily", interval: 1 },
  weekdays: { freq: "weekly", interval: 1, days: [1, 2, 3, 4, 5] },
  weekly: { freq: "weekly", interval: 1 },
  monthly: { freq: "monthly", interval: 1 },
};

function TaskEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const { act } = useApp();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [date, setDate] = useState(task.due_date ?? "");
  const [time, setTime] = useState(task.due_time?.slice(0, 5) ?? "");
  const [priority, setPriority] = useState(task.priority);
  const [repeat, setRepeat] = useState<Repeat>(repeatOf(task.recurrence));
  const [place, setPlace] = useState(placeValue(task));

  const remove = () => {
    leave({ k: "task", id: task.id });
    void act(() => deleteTaskAction(task.id), { op: { type: "drop", id: task.id }, sound: "remove" });
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { project, area } = placeIds(place);
    const same = place === placeValue(task);
    const next = { title: title.trim(), notes: notes.trim() || null, due_date: date || null, due_time: (date && time) || null, priority };
    const before: typeof next = { title: task.title, notes: task.notes, due_date: task.due_date, due_time: task.due_time?.slice(0, 5) ?? null, priority: task.priority };
    // Send only what changed, so the log says exactly that.
    const patch = Object.fromEntries((Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== before[k]).map((k) => [k, next[k]])) as Partial<typeof next>;
    const input = {
      ...patch,
      ...(same ? {} : { project, area }),
      ...(repeat === "custom" || repeat === repeatOf(task.recurrence) ? {} : { recurrence: repeat ? RULES[repeat] : null }),
    };
    onClose();
    if (!Object.keys(input).length) return;
    await act(() => updateTaskAction(task.id, input), {
      op: {
        type: "edit",
        id: task.id,
        patch: { ...patch, ...(same ? {} : { project_id: project, area_id: area }) },
      },
    });
  };

  return (
    <div className="editor" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form className="stack" onSubmit={save}>
        <MentionField aria-label="Task" value={title} onValue={setTitle} required maxLength={500} autoFocus />
        <MentionField multiline aria-label="Notes" placeholder="Notes" rows={2} value={notes} onValue={setNotes} maxLength={20000} />
        <div className="grid">
          <Labeled label="Due">
            <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Labeled>
          <Labeled label="At">
            <input className="field" type="time" value={time} disabled={!date} onChange={(e) => setTime(e.target.value)} />
          </Labeled>
          <Labeled label="Priority">
            <select className="field" value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
              {PRIORITY_LABELS.map((l, i) => (
                <option key={l} value={i}>
                  {l}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label="Repeats">
            <select className="field" value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
              <option value="">Never</option>
              <option value="daily">Every day</option>
              <option value="weekdays">Weekdays</option>
              <option value="weekly">Every week</option>
              <option value="monthly">Every month</option>
              {repeat === "custom" && <option value="custom">On its own schedule</option>}
            </select>
          </Labeled>
          <Labeled label="Lives in">
            <PlaceSelect value={place} onChange={setPlace} />
          </Labeled>
        </div>
        <div className="between">
          <span className="row">
            <button className="btn strong">OK</button>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
          </span>
          {/* Undo in the agent window brings it back, so one click is enough. */}
          <button type="button" className="btn" onClick={remove}>
            Delete
          </button>
        </div>
      </form>
      {task.status !== "done" && <TaskReminders taskId={task.id} due={task.due_date} />}
    </div>
  );
}

type Where = { project?: string | null; area?: string | null };

/** "Buy milk tomorrow 5pm" works: the date and time come out of the words, and "#Name" picks a project. */
function useAddTask() {
  const { act, data } = useApp();
  return (text: string, place: Where, due?: string) => {
    const projects = [...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted].filter((p) => !p.archived_at);
    const q = parseQuickAdd(text, { today: data.today, projects });
    const where = q.project_id ? { project: q.project_id } : place;
    const input = { title: q.title || text, ...where, due_date: q.due_date ?? (q.due_time ? data.today : due), due_time: q.due_time, priority: q.priority };
    return act(() => createTaskAction(input), { op: { type: "add-task", task: draftTask(data.userId, input) }, sound: "add" });
  };
}

/** The box for a new task anywhere, with a menu for where it goes. It starts at `area`. */
export function NewTask({ area, due }: { area?: string; due?: string }) {
  const add = useAddTask();
  const [place, setPlace] = useState(area ? `a:${area}` : "");
  return (
    <OneLine label="New task" onSubmit={(text) => add(text, placeIds(place), due)}>
      <PlaceSelect label="Goes in" none="No project" value={place} onChange={setPlace} />
    </OneLine>
  );
}

const lineId = (project: string) => `add-${project}`;

/** Beside the name of a project whose list is long, to get to its empty line without scrolling. */
export function AddButton({ project, tasks }: { project: { id: string; name: string }; tasks: Task[] }) {
  if (tasks.length <= LONG) return null;
  return (
    <button type="button" className="btn small" aria-label={`Add a task to ${project.name}`} title="New task" onClick={() => document.getElementById(lineId(project.id))?.focus()}>
      +
    </button>
  );
}

/** The empty line under a project's tasks. Type, press Enter, and it is ready for the next one. */
export function AddTask({ project }: { project: { id: string; name: string } }) {
  const { data } = useApp();
  const add = useAddTask();
  const [text, setText] = useState("");
  const line = useRef<HTMLFormElement>(null);
  // Each new task pushes the line down, so a box that scrolls follows it.
  useLayoutEffect(() => {
    if (line.current?.contains(document.activeElement)) line.current.scrollIntoView({ block: "nearest" });
  }, [data.openTasks.length]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    if ((await add(t, { project: project.id })) === null) setText((now) => now || t);
  };
  return (
    <form ref={line} className="task add" onSubmit={submit}>
      <span aria-hidden="true">+</span>
      <MentionField
        id={lineId(project.id)}
        aria-label={`New task in ${project.name}`}
        placeholder="New task"
        enterKeyHint="done"
        maxLength={2000}
        value={text}
        onValue={setText}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          setText("");
          e.currentTarget.blur();
        }}
      />
      {text.trim() && <button className="btn small">Add</button>}
    </form>
  );
}

/** Tasks finished before today, folded away. */
export function Finished({ tasks: all }: { tasks: Task[] }) {
  const { data } = useApp();
  const today = new Set(finishedToday(data).map((t) => t.id));
  const tasks = all.filter((t) => !today.has(t.id));
  const [open, setOpen] = useState(false);
  if (!tasks.length) return null;
  return (
    <div style={{ paddingTop: 10 }}>
      <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide" : "Show"} finished earlier ({tasks.length})
      </button>
      {open && tasks.map((t) => <TaskRow key={t.id} task={t} />)}
    </div>
  );
}

