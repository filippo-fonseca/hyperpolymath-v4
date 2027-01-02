"use client";

import { useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { completeTaskAction, createTaskAction, createTasksAction, deleteTaskAction, reopenTaskAction, updateTaskAction } from "@/app/actions/tasks";
import { draftTask, isDraft } from "@/lib/changes";
import type { DashboardData, Task } from "@/lib/dashboard-types";
import { PRIORITY_LABELS } from "@/lib/format";
import { explain, parseQuickAdd, pastedLines, quickTask, type TokenKind } from "@/lib/quick-add";
import { recurrenceSchema, type Recurrence } from "@/lib/recurrence";
import { localDate } from "@/lib/time";
import { useApp } from "./context";
import { Labeled, PlaceSelect, placeIds, placeValue } from "./fields";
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

/**
 * Typing new tasks. "Trash every monday 8pm" works: the repeat, date and time
 * come out of the words and show under the box, and "#Name" picks a project.
 * A pasted list offers to become one task for each line.
 */
function useTyped(place: Where, due?: string) {
  const { act, data } = useApp();
  const [text, setText] = useState("");
  const [ignore, setIgnore] = useState<TokenKind[]>([]);
  const [lines, setLines] = useState<string[]>([]);
  const projects = [...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted].filter((p) => !p.archived_at);
  const read = (line: string) => parseQuickAdd(line, { today: data.today, projects, ignore });
  const toTask = (line: string) => quickTask(read(line), line, data.today, { place, due });
  const hints = text.trim() ? explain(read(text), data.today, projects) : [];
  const change = (t: string) => {
    setText(t);
    if (!t) setIgnore([]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const line = text.trim();
    if (!line) return;
    const input = toTask(line);
    change("");
    if ((await act(() => createTaskAction(input), { op: { type: "add-tasks", tasks: [draftTask(data.userId, input)] }, sound: "add" })) === null) setText((now) => now || line);
  };
  const addLines = async () => {
    const inputs = lines.map(toTask);
    setLines([]);
    if ((await act(() => createTasksAction(inputs), { op: { type: "add-tasks", tasks: inputs.map((t) => draftTask(data.userId, t)) }, sound: "add" })) === null) setLines(lines);
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const several = pastedLines(e.clipboardData.getData("text/plain"));
    if (several.length < 2) return;
    e.preventDefault();
    setLines(several);
  };

  const under = (
    <>
      {hints.length > 0 && (
        <div className="pills" aria-live="polite">
          {hints.map((h) => (
            <button key={h.kind} type="button" className="pill now" title="Keep these words in the title instead" aria-label={`${h.label}. Keep these words in the title instead`} onClick={() => setIgnore([...ignore, h.kind])}>
              {h.label} <span aria-hidden="true">x</span>
            </button>
          ))}
        </div>
      )}
      {lines.length > 0 && (
        <div className="pale">
          <ul className="scrolls" style={{ margin: "0 0 8px" }}>
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          <span className="row">
            <button type="button" className="btn strong" autoFocus onClick={() => void addLines()}>
              Add {lines.length} tasks
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setText(lines.join(" "));
                setLines([]);
              }}
            >
              Just one
            </button>
            <button type="button" className="btn" onClick={() => setLines([])}>
              Cancel
            </button>
          </span>
        </div>
      )}
    </>
  );
  return { text, change, submit, onPaste, under };
}

/** The box for a new task anywhere, with a menu for where it goes. It starts at `area`. */
export function NewTask({ area, due }: { area?: string; due?: string }) {
  const [place, setPlace] = useState(area ? `a:${area}` : "");
  const typed = useTyped(placeIds(place), due);
  return (
    <div>
      <form className="row" onSubmit={typed.submit}>
        <MentionField aria-label="New task" placeholder="New task" value={typed.text} maxLength={2000} onValue={typed.change} onPaste={typed.onPaste} />
        <PlaceSelect label="Goes in" none="No project" value={place} onChange={setPlace} />
        <button className="btn">Submit</button>
      </form>
      {typed.under}
    </div>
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
  const { text, change, submit, onPaste, under } = useTyped({ project: project.id });
  const line = useRef<HTMLFormElement>(null);
  // Each new task pushes the line down, so a box that scrolls follows it.
  useLayoutEffect(() => {
    if (line.current?.contains(document.activeElement)) line.current.scrollIntoView({ block: "nearest" });
  }, [data.openTasks.length]);
  return (
    <>
      <form ref={line} className="task add" onSubmit={submit}>
        <span aria-hidden="true">+</span>
        <MentionField
          id={lineId(project.id)}
          aria-label={`New task in ${project.name}`}
          placeholder="New task"
          enterKeyHint="done"
          maxLength={2000}
          value={text}
          onValue={change}
          onPaste={onPaste}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            change("");
            e.currentTarget.blur();
          }}
        />
        {text.trim() && <button className="btn small">Add</button>}
      </form>
      {under}
    </>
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

