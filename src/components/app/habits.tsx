"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { createHabitAction, deleteHabitAction, logHabitAction, updateHabitAction } from "@/app/actions/habits";
import { newHabit } from "@/lib/changes";
import type { Habit } from "@/lib/dashboard-types";
import { WEEKDAYS_LONG, WEEKDAYS_SHORT } from "@/lib/format";
import { weekdayOf } from "@/lib/time";
import { useApp } from "./context";
import { drag } from "./drag";
import { ConfirmButton, Labeled, useHiddenSave } from "./fields";
import { Pill } from "./pill";

const DONE = 3;
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

export function useHabitToggle() {
  const { act } = useApp();
  return (h: Habit, date: string, on: boolean) => {
    const progress = on ? DONE : 0;
    void act(() => logHabitAction(h.id, progress, date), { op: { type: "habit", id: h.id, date, progress }, sound: on ? "done" : "undo" });
  };
}

/** One habit with this week's boxes. */
export function HabitWeek({ h }: { h: Habit }) {
  const { data } = useApp();
  const toggle = useHabitToggle();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className="habit" {...drag("habit", h.id, h.name)}>
        <span>
          <button type="button" className="plain" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            <b>{h.name}</b>
          </button>
          {h.streak > 1 && <> <Pill>{h.streak} in a row</Pill></>}
        </span>
        <div className="week">
          {h.week.map(({ date, progress, scheduled }) => {
            const wd = weekdayOf(date);
            return (
              <label key={date} className={scheduled ? undefined : "off"}>
                {WEEKDAYS_SHORT[wd]}
                <input
                  type="checkbox"
                  aria-label={`${h.name}, ${WEEKDAYS_LONG[wd]}`}
                  checked={progress >= DONE}
                  disabled={date > data.today}
                  onChange={(e) => toggle(h, date, e.target.checked)}
                />
              </label>
            );
          })}
        </div>
      </div>
      {editing && <HabitEditor h={h} onClose={() => setEditing(false)} />}
    </>
  );
}

function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <fieldset className="row" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="sr">Days</legend>
      {MONDAY_FIRST.map((d) => {
        const on = days.includes(d);
        return (
          <button key={d} type="button" className={`btn small${on ? " on" : ""}`} aria-pressed={on} onClick={() => onChange(on ? days.filter((x) => x !== d) : [...days, d].sort())}>
            {WEEKDAYS_SHORT[d]}
          </button>
        );
      })}
    </fieldset>
  );
}

function HabitForm({ start, submit, onClose, button, children }: { start: { name: string; days: number[]; area: string | null }; submit: (v: { name: string; days_of_week: number[]; area: string | null }) => Promise<unknown>; onClose: () => void; button: string; children?: ReactNode }) {
  const { data } = useApp();
  const [name, setName] = useState(start.name);
  const [days, setDays] = useState(start.days);
  const [area, setArea] = useState(start.area ?? "");
  const [hidden, hideAndSave] = useHiddenSave(onClose);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void hideAndSave(() => submit({ name: name.trim(), days_of_week: days, area: area || null }));
  };
  if (hidden) return null;
  return (
    <form className="editor" onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="grid">
        <Labeled label="Habit">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus />
        </Labeled>
        <Labeled label="Area">
          <select className="field" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">None</option>
            {data.areas.areas.filter((a) => !a.archived_at || a.id === area).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Labeled>
      </div>
      <DayPicker days={days} onChange={setDays} />
      <div className="between">
        <span className="row">
          <button className="btn strong" disabled={!days.length}>
            {button}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </span>
        {children}
      </div>
    </form>
  );
}

function HabitEditor({ h, onClose }: { h: Habit; onClose: () => void }) {
  const { act } = useApp();
  return (
    <HabitForm start={{ name: h.name, days: h.days_of_week, area: h.area_id }} submit={(v) => act(() => updateHabitAction(h.id, v), { op: { type: "edit-habit", id: h.id, patch: { name: v.name, days_of_week: v.days_of_week, area_id: v.area } } })} onClose={onClose} button="OK">
      <ConfirmButton label="Delete" ask="Delete this habit?" onYes={() => void act(() => deleteHabitAction(h.id), { op: { type: "drop-item", list: "habits", id: h.id }, sound: "remove" })} />
    </HabitForm>
  );
}

export function NewHabit({ area }: { area?: string }) {
  const { act, data } = useApp();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="link" onClick={() => setOpen(true)}>
        New habit
      </button>
    );
  }
  const add = (v: { name: string; days_of_week: number[]; area: string | null }) => {
    const habit = newHabit(data.userId, v, data.today);
    return act(() => createHabitAction(v, habit.id), { op: { type: "add-habit", habit }, sound: "add" });
  };
  return <HabitForm start={{ name: "", days: [0, 1, 2, 3, 4, 5, 6], area: area ?? null }} submit={add} onClose={() => setOpen(false)} button="Add habit" />;
}
