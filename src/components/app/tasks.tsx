"use client";

import { useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type ReactNode } from "react";
import { completeTaskAction, createTaskAction, createTasksAction, reopenTaskAction } from "@/app/actions/tasks";
import { draftTask, isDraft } from "@/lib/changes";
import { byDue } from "@/lib/drag";
import type { DashboardData, Task } from "@/lib/dashboard-types";
import { PRIORITY_LABELS, describeRepeat } from "@/lib/format";
import { explain, parseQuickAdd, pastedLines, quickTask, type TokenKind } from "@/lib/quick-add";
import { readSteps, writeSteps } from "@/lib/steps";
import { localDate } from "@/lib/time";
import { Drop, Select } from "../ui/menu";
import { useApp } from "./context";
import { drag, drop } from "./drag";
import { EditText, Prop, VALUE } from "./inline";
import { Linked, MentionField, Openable } from "./mentions";
import { TaskMore, dueInput, repeatInput, repeatRule, useEditTask } from "./more";
import { DayField, PlaceSelect, RepeatPanel, TimeField, placeIds, placeValue } from "./pickers";
import { DuePill, dueLook, dueWords } from "./pill";
import { TaskReminders } from "./reminders";
import { StepCount, Steps } from "./steps";

export { byDue };

const DAY_MS = 24 * 3_600_000;
/** More tasks than this can push the empty line out of sight. */
const LONG = 5;

/** What you finished today, in your timezone. Older finished tasks fold away or drop off. */
export const finishedToday = (data: DashboardData) => data.doneTasks.filter((t) => t.completed_at && localDate(new Date(t.completed_at), data.tz) === data.today);

export const isMine = (t: { created_by: string }) => t.created_by === "you";

export function TaskRow({ task, startOpen = false, extra }: { task: Task; startOpen?: boolean; extra?: ReactNode }) {
  const { data, act, nowMs } = useApp();
  const [open, setOpen] = useState(startOpen);
  const done = task.status === "done";
  const draft = isDraft(task);
  const edit = useEditTask(task);
  // Who added it matters while it is news.
  const fresh = !isMine(task) && nowMs - Date.parse(task.created_at) < DAY_MS;

  const toggle = () => {
    if (done) return void act(() => reopenTaskAction(task.id), { op: { type: "reopen", id: task.id }, sound: "undo" });
    const lastToday = !!task.due_date && task.due_date <= data.today && data.openTasks.filter((t) => t.due_date && t.due_date <= data.today).length === 1;
    void act(() => completeTaskAction(task.id), { op: { type: "done", id: task.id }, sound: lastToday ? "fanfare" : "done" });
  };

  return (
    <>
      <div className={`task${done ? " done" : ""}`} data-menu="" onKeyDown={(e) => open && e.key === "Escape" && setOpen(false)} {...(draft ? {} : drag("task", task.id, task.title))} {...drop("task", task.id)}>
        <input type="checkbox" checked={done} disabled={draft} onChange={toggle} aria-label={`${done ? "Reopen" : "Finish"}: ${task.title}`} />
        <span className="name">
          {draft ? (
            <>
              <Linked text={task.title} /> <span className="quiet">(saving)</span>
            </>
          ) : open ? (
            <EditText as="span" label="Task" value={task.title} source={task.id} required maxLength={500} start={!startOpen} onSave={(title) => edit({ title })} />
          ) : (
            <Openable
              text={task.title}
              source={task.id}
              open={open}
              onToggle={() => setOpen(!open)}
              lead={task.priority === 3 && !done && <><span className="pill late at-pill" role="img" aria-label="High priority">!</span> </>}
            />
          )}{" "}
          {task.status === "doing" && <span className="pill doing">Doing</span>} <StepCount notes={task.notes} /> {fresh && <span className="pill bot">{task.created_by}</span>}
        </span>
        {!done && task.due_date && (draft ? <DuePill date={task.due_date} time={task.due_time} /> : <DayField label="Due" value={task.due_date} onChange={(d) => void edit(dueInput(d))} className={dueLook(task.due_date, data.today)}>{dueWords(task.due_date, task.due_time, data.today)}</DayField>)}
        {!draft && extra}
        {!draft && <TaskMore task={task} />}
      </div>
      {open && !draft && <TaskEditor task={task} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Everything about a task, each line changed where it stands and saved on its own. */
function TaskEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const { data } = useApp();
  const edit = useEditTask(task);
  const { text, steps } = readSteps(task.notes);
  const rule = repeatRule(task);
  const repeats = rule ? describeRepeat({ ...rule, month_day: undefined }) : "Never";
  return (
    <div className="editor" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <EditText multiline label="Notes" placeholder="Add notes" value={text} source={task.id} maxLength={20000} onSave={(t) => edit({ notes: writeSteps(t, steps) })} />
      <Steps task={task} />
      <div className="props">
        <Prop label="Due">
          <DayField label="Due" className={VALUE} value={task.due_date} onChange={(d) => void edit(dueInput(d))} />
          {task.due_date && <TimeField label="Time" className={VALUE} empty="Add a time" value={task.due_time?.slice(0, 5) ?? null} onChange={(t) => void edit({ due_time: t })} />}
        </Prop>
        <Prop label="Lives in">
          <PlaceSelect className={VALUE} value={placeValue(task)} onChange={(v) => void edit(placeIds(v))} />
        </Prop>
        <Prop label="Priority">
          <Select label="Priority" className={VALUE} value={String(task.priority)} options={PRIORITIES} onChange={(p) => void edit({ priority: Number(p) })} />
        </Prop>
        <Prop label="Repeats">
          <Drop label={`Repeats: ${repeats}`} className={VALUE} panel={(close) => <RepeatPanel value={rule} close={close} onPick={(r) => void edit(repeatInput(task, r, data.today))} />}>
            <span>{repeats}</span>
          </Drop>
        </Prop>
      </div>
      <div className="between">
        {task.status !== "done" ? <TaskReminders taskId={task.id} due={task.due_date} /> : <span />}
        <button type="button" className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

const PRIORITIES = PRIORITY_LABELS.map((label, i) => ({ value: String(i), label })).reverse();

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

