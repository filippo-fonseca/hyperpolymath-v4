"use client";

import { useState, type FormEvent } from "react";
import { cancelReminderAction, setReminderAction, snoozeReminderAction, updateReminderAction } from "@/app/actions/tasks";
import { newReminder, nextFireAt } from "@/lib/changes";
import type { ReminderRow } from "@/lib/dashboard-types";
import { instantLabel } from "@/lib/format";
import { describeSchedule, scheduleSchema, type Schedule } from "@/lib/schedule";
import { More, Select } from "../ui/menu";
import { useApp } from "./context";
import { Labeled, useHiddenSave } from "./fields";
import { DayField, TimeField } from "./pickers";
import { Pill } from "./pill";

type How = "once" | "daily" | "weekdays" | "hourly";

const HOW: { value: How; label: string }[] = [
  { value: "once", label: "Once" },
  { value: "daily", label: "Every day" },
  { value: "weekdays", label: "Weekdays" },
  { value: "hourly", label: "Every hour, 9am to 9pm" },
];

function toSchedule(how: How, date: string, time: string): Schedule {
  if (how === "once") return { type: "once", date, time };
  if (how === "hourly") return { type: "interval", every_minutes: 60, window: { start: "09:00", end: "21:00" } };
  return { type: "daily", times: [time], ...(how === "weekdays" ? { days: [1, 2, 3, 4, 5] } : {}) };
}

function fromSchedule(raw: unknown, today: string): { how: How; date: string; time: string } {
  const s = scheduleSchema.safeParse(raw).data;
  if (s?.type === "once") return { how: "once", date: s.date, time: s.time };
  if (s?.type === "daily") return { how: s.days?.length === 5 ? "weekdays" : "daily", date: today, time: s.times[0] };
  return { how: s ? "hourly" : "once", date: today, time: "09:00" };
}

/** Add a reminder, or edit one. Reminders on a task repeat until it's done. */
function ReminderForm({ taskId, editing, due, onDone }: { taskId?: string; editing?: ReminderRow; due?: string | null; onDone: () => void }) {
  const { act, data } = useApp();
  const start = editing ? fromSchedule(editing.schedule, data.today) : { how: "once" as How, date: due && due >= data.today ? due : data.today, time: "09:00" };
  const [message, setMessage] = useState(editing?.message ?? "");
  const [how, setHow] = useState<How>(start.how);
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const needsWords = !taskId && !editing?.task_id;

  const [hidden, hideAndSave] = useHiddenSave(onDone);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const schedule = toSchedule(how, date, time);
    const words = message.trim() || null;
    // Without a task there is no "until done", so a repeating one runs until it's cancelled.
    const until = needsWords && how !== "once" ? { until: "date" as const, until_date: "2099-12-31" } : needsWords ? { until: "once" as const } : {};
    if (editing) {
      const patch = { message: words, schedule, next_fire_at: nextFireAt(schedule, data.tz) };
      return void hideAndSave(() => act(() => updateReminderAction(editing.id, { message: words, schedule, ...until }), { op: { type: "edit-reminder", id: editing.id, patch } }));
    }
    const task = data.openTasks.find((t) => t.id === taskId) ?? null;
    const reminder = newReminder(data.userId, { task, message: words, schedule, ...until }, data.tz);
    void hideAndSave(() => act(() => setReminderAction({ task_id: taskId ?? null, message: words, schedule, ...until }, reminder.id), { op: { type: "add-reminder", reminder }, sound: "add" }));
  };
  if (hidden) return null;

  return (
    <form className="grid" onSubmit={submit}>
      {needsWords && (
        <Labeled label="Remind me to">
          <input className="field" value={message} onChange={(e) => setMessage(e.target.value)} required maxLength={500} autoFocus />
        </Labeled>
      )}
      <Labeled label="How often">
        <Select label="How often" value={how} options={HOW} onChange={setHow} />
      </Labeled>
      {how === "once" && (
        <Labeled label="Day">
          <DayField label="Day" value={date} none={null} min={data.today} onChange={(d) => d && setDate(d)} />
        </Labeled>
      )}
      {how !== "hourly" && (
        <Labeled label="Time">
          <TimeField label="Time" value={time} none={null} onChange={(t) => t && setTime(t)} />
        </Labeled>
      )}
      <div className="row" style={{ alignSelf: "end" }}>
        <button className="btn">{editing ? "OK" : "Set reminder"}</button>
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ReminderLine({ r, title }: { r: ReminderRow; title?: string }) {
  const { act, data } = useApp();
  const [editing, setEditing] = useState(false);
  const schedule = scheduleSchema.safeParse(r.schedule).data;
  const snooze = (minutes: number) =>
    void act(() => snoozeReminderAction(r.id, minutes), { op: { type: "edit-reminder", id: r.id, patch: { next_fire_at: new Date(Date.now() + minutes * 60_000).toISOString() } } });
  if (editing) {
    return (
      <li>
        <ReminderForm editing={r} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className="between" data-menu="">
      <span>
        {title && <b>{title}</b>}
        <span className="pills">
          <Pill>
            {schedule ? describeSchedule(schedule) : "reminder"}
            {r.until_kind === "done" ? ", until done" : ""}
          </Pill>
          {r.next_fire_at && <Pill>next {instantLabel(r.next_fire_at, data.tz, data.today)}</Pill>}
        </span>
      </span>
      <More
        name={title ?? "this reminder"}
        items={[
          { label: "Edit", run: () => setEditing(true) },
          { label: "Snooze 10 minutes", run: () => snooze(10) },
          { label: "Snooze 1 hour", run: () => snooze(60) },
          { label: "Snooze until this time tomorrow", run: () => snooze(24 * 60) },
          { label: "Cancel it", danger: true, run: () => void act(() => cancelReminderAction(r.id), { op: { type: "drop-reminders", ids: [r.id] }, sound: "remove" }) },
        ]}
      />
    </li>
  );
}

/** Reminders on one task. */
export function TaskReminders({ taskId, due }: { taskId: string; due: string | null }) {
  const { data } = useApp();
  const [adding, setAdding] = useState(false);
  const mine = data.reminders.filter((r) => r.task_id === taskId);
  return (
    <div>
      {mine.length > 0 && (
        <ul className="lines">
          {mine.map((r) => (
            <ReminderLine key={r.id} r={r} />
          ))}
        </ul>
      )}
      {adding ? (
        <ReminderForm taskId={taskId} due={due} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="link" onClick={() => setAdding(true)}>
          Remind me
        </button>
      )}
    </div>
  );
}

/** Every active reminder, for Today. */
export function AllReminders() {
  const { data } = useApp();
  const [adding, setAdding] = useState(false);
  return (
    <section>
      <h2>Reminders</h2>
      {data.reminders.length > 0 && (
        <ul className="lines">
          {data.reminders.map((r) => (
            <ReminderLine key={r.id} r={r} title={r.message ?? r.task?.title ?? "Reminder"} />
          ))}
        </ul>
      )}
      {adding ? (
        <div className="editor">
          <ReminderForm onDone={() => setAdding(false)} />
        </div>
      ) : (
        <button type="button" className="link" onClick={() => setAdding(true)}>
          New reminder
        </button>
      )}
    </section>
  );
}
