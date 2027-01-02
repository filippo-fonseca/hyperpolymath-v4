"use client";

import { useState, type FormEvent } from "react";
import { completeTaskAction, createTaskAction, createTasksAction, deleteTaskAction, reopenTaskAction, updateTaskAction } from "@/app/actions/tasks";
import { draftTask, isDraft } from "@/lib/changes";
import type { Task } from "@/lib/dashboard-types";
import { PRIORITY_LABELS, dueLabel, timeLabel } from "@/lib/format";
import { explain, parseQuickAdd, pastedLines, quickTask, type TokenKind } from "@/lib/quick-add";
import { recurrenceSchema, type Recurrence } from "@/lib/recurrence";
import { useApp } from "./context";
import { Labeled, PlaceSelect, placeIds, placeValue } from "./fields";
import { Linked, MentionField, Openable } from "./mentions";
import { leave } from "./nav";
import { TaskReminders } from "./reminders";

const NO_DATE = "9999";
const DAY_MS = 24 * 3_600_000;

/** Soonest first, then by importance, then oldest. */
export function byDue(a: Task, b: Task) {
  const when = (t: Task) => `${t.due_date ?? NO_DATE} ${t.due_time ?? "99"}`;
  return when(a).localeCompare(when(b)) || b.priority - a.priority || a.created_at.localeCompare(b.created_at);
}

export const isMine = (t: { created_by: string }) => t.created_by === "you";

export function TaskRow({ task, startOpen = false }: { task: Task; startOpen?: boolean }) {
  const { data, act, nowMs } = useApp();
  const [open, setOpen] = useState(startOpen);
  const done = task.status === "done";
  const draft = isDraft(task);
  // Who added it matters while it is news.
  const fresh = !isMine(task) && nowMs - Date.parse(task.created_at) < DAY_MS;
  const due = done ? null : dueLabel(task.due_date, data.today);
  const late = !done && !!task.due_date && task.due_date < data.today;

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
              lead={task.priority === 3 && !done && <b aria-label="High priority">! </b>}
            />
          )}{" "}
          {fresh && <span className="tag">{task.created_by}</span>}
        </span>
        {due && (
          <i className={late ? "late" : undefined}>
            {due}
            {task.due_time && !late ? ` ${timeLabel(task.due_time)}` : ""}
          </i>
        )}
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

/** "Trash every monday 8pm" works: the repeat, date and time come out of the words, and show as you type. */
export function NewTask({ place, due }: { place?: { project?: string; area?: string }; due?: string }) {
  const { act, data } = useApp();
  const [text, setText] = useState("");
  const [ignore, setIgnore] = useState<TokenKind[]>([]);
  const [lines, setLines] = useState<string[]>([]);
  const projects = [...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted].filter((p) => !p.archived_at);
  const read = (line: string) => quickTask(parseQuickAdd(line, { today: data.today, projects, ignore }), line, data.today, { place, due });
  const hints = text.trim() ? explain(parseQuickAdd(text, { today: data.today, projects, ignore }), data.today, projects) : [];
  const clear = () => {
    setText("");
    setIgnore([]);
    setLines([]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const line = text.trim();
    if (!line) return;
    const input = read(line);
    clear();
    if ((await act(() => createTaskAction(input), { op: { type: "add-tasks", tasks: [draftTask(data.userId, input)] }, sound: "add" })) === null) setText((now) => now || line);
  };
  const addLines = async () => {
    const was = lines;
    const inputs = was.map(read);
    clear();
    if ((await act(() => createTasksAction(inputs), { op: { type: "add-tasks", tasks: inputs.map((t) => draftTask(data.userId, t)) }, sound: "add" })) === null) setLines(was);
  };

  return (
    <div>
      <form className="row" onSubmit={submit}>
        <MentionField
          id="new-task"
          aria-label="New task"
          placeholder="New task"
          value={text}
          maxLength={2000}
          onValue={(t) => {
            setText(t);
            if (!t) setIgnore([]);
          }}
          onPaste={(e) => {
            const several = pastedLines(e.clipboardData.getData("text/plain"));
            if (several.length < 2) return;
            e.preventDefault();
            setLines(several);
          }}
        />
        <button className="btn">Submit</button>
      </form>
      {hints.length > 0 && (
        <div className="hints" aria-live="polite">
          {hints.map((h) => (
            <button key={h.kind} type="button" className="hint" title="Keep these words in the title instead" aria-label={`${h.label}. Keep these words in the title instead`} onClick={() => setIgnore([...ignore, h.kind])}>
              {h.label} <span aria-hidden="true">x</span>
            </button>
          ))}
        </div>
      )}
      {lines.length > 0 && (
        <div className="pale" style={{ marginTop: 6 }}>
          <ul style={{ margin: "0 0 8px", maxHeight: 180, overflowY: "auto" }}>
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
    </div>
  );
}

/** Finished tasks, folded away. */
export function Finished({ tasks }: { tasks: Task[] }) {
  const [open, setOpen] = useState(false);
  if (!tasks.length) return null;
  return (
    <div style={{ paddingTop: 10 }}>
      <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide" : "Show"} finished ({tasks.length})
      </button>
      {open && tasks.map((t) => <TaskRow key={t.id} task={t} />)}
    </div>
  );
}

