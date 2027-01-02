"use client";

import { Suspense, use, useState, type FormEvent } from "react";
import { createEventAction, deleteEventAction, listEventsAction, updateEventAction } from "@/app/actions/calendar";
import { isDraft } from "@/lib/changes";
import type { CalendarEvent } from "@/lib/dashboard-types";
import { WEEKDAYS_SHORT, longDate, shortDate, timeLabel } from "@/lib/format";
import { shiftEvent } from "@/lib/shift-event";
import { addDays, daysBetween, weekdayOf, zonedParts } from "@/lib/time";
import { useApp } from "./context";
import { drag, drop, opens, useEventMover } from "./drag";
import { Labeled } from "./fields";
import { MentionField } from "./mentions";
import { EventMore, TaskMore } from "./more";
import { To } from "./nav";
import { DayField, TimeField } from "./pickers";
import { EventText, eventLook } from "./pill";
import { byDue } from "./tasks";

const DAYS = 14;

/** Events touching a day, with the time each starts ("2pm"), or null when it lasts all day. */
export function eventsOn(events: CalendarEvent[], date: string, tz: string) {
  return events
    .filter((e) => {
      // An all-day event ends on the morning after its last day.
      if (e.all_day) return e.start.slice(0, 10) <= date && (e.end.slice(0, 10) > date || e.start.slice(0, 10) === date);
      return zonedParts(new Date(e.start), tz).date === date;
    })
    .map((e) => ({ e, time: e.all_day ? null : timeLabel(zonedParts(new Date(e.start), tz).time) }));
}

export function CalendarPage() {
  return (
    <>
      <h1>Calendar</h1>
      <hr />
      <Suspense fallback={<p className="dots">Reading your calendar</p>}>
        <Weeks />
      </Suspense>
    </>
  );
}

function Weeks() {
  const { calendar, data, act } = useApp();
  const loaded = use(calendar);
  const [shown, setShown] = useState<{ from: string; events: CalendarEvent[] } | null>(null);
  const [editing, setEditing] = useState<{ event?: CalendarEvent; date: string } | null>(null);
  const from = shown?.from ?? loaded.from;
  // Events you just moved, until Google's own copy arrives in place of the old one.
  const [moved, setMoved] = useState<ReadonlyMap<CalendarEvent, CalendarEvent>>(new Map());
  const events = (shown?.events ?? loaded.events).map((e) => moved.get(e) ?? e);
  const connected = loaded.accounts.length > 0;

  const show = async (start: string) => {
    if (start === loaded.from) return setShown(null);
    const res = connected ? await act(() => listEventsAction(start, addDays(start, DAYS - 1)), { sound: "click" }) : [];
    if (res) setShown({ from: start, events: res });
  };
  // Other weeks are fetched on their own, so read them again after a change.
  const changed = () => {
    setEditing(null);
    if (shown) void show(shown.from);
  };

  const move = (id: string, day: string, to: string) => {
    const event = (shown?.events ?? loaded.events).find((e) => e.id === id);
    if (!event) return;
    const { next, patch } = shiftEvent(moved.get(event) ?? event, daysBetween(day, to), data.tz);
    setMoved((m) => new Map(m).set(event, next));
    void act(() => updateEventAction(event.id, patch)).then((ok) => {
      if (ok) return void (shown && show(shown.from));
      setMoved((m) => new Map([...m].filter(([e]) => e !== event)));
    });
  };
  useEventMover((picked, to) => move(picked.slice(11), picked.slice(0, 10), to));

  const tasks = [...data.openTasks].sort(byDue);
  return (
    <>
      <div className="between" style={{ paddingBottom: 8 }}>
        <span className="row">
          <button type="button" className="btn" {...opens} onClick={() => void show(addDays(from, -DAYS))}>
            Earlier
          </button>
          <button type="button" className="btn" disabled={!shown} onClick={() => setShown(null)}>
            Today
          </button>
          <button type="button" className="btn" {...opens} onClick={() => void show(addDays(from, DAYS))}>
            Later
          </button>
        </span>
        {connected ? (
          <button type="button" className="btn" onClick={() => setEditing({ date: data.today })}>
            New event
          </button>
        ) : loaded.configured ? (
          <a href="/api/google/connect">Connect Google Calendar</a>
        ) : null}
      </div>
      {loaded.error && <p className="oops">Your calendar didn&apos;t load: {loaded.error}</p>}
      {editing && <EventEditor key={editing.event?.id ?? "new"} event={editing.event} date={editing.date} onClose={() => setEditing(null)} onChanged={changed} />}
      <div className="tbl cal">
        {Array.from({ length: DAYS }, (_, i) => {
          const date = addDays(from, i);
          const day = Number(date.slice(8));
          return (
            <section key={date} className={`cell day${date === data.today ? " now" : ""}`} aria-label={longDate(date)} {...drop("day", date)}>
              <header>
                <To view={{ k: "day", id: date }}>
                  <b>{i === 0 || day === 1 ? shortDate(date).replace(/^\w+, /, "") : day}</b>
                </To>
                <span>{WEEKDAYS_SHORT[weekdayOf(date)]}</span>
              </header>
              <div>
                {eventsOn(events, date, data.tz).map(({ e, time }) => (
                  <span key={e.id} className="with-more" data-menu="">
                    <button type="button" {...eventLook(e)} {...drag("event", `${date}|${e.id}`, e.title)} onClick={() => setEditing({ event: e, date })}>
                      <EventText time={time}>{e.title}</EventText>
                    </button>
                    <EventMore e={e} date={date} onEdit={() => setEditing({ event: e, date })} onMove={(to) => move(e.id, date, to)} onChanged={changed} />
                  </span>
                ))}
                {tasks
                  .filter((t) => t.due_date === date)
                  .map((t) => (
                    <span key={t.id} className="with-more" data-menu="">
                      <To view={{ k: "task", id: t.id }} className="pill event todo" {...drag("task", t.id, t.title)}>
                        <EventText time={timeLabel(t.due_time)}>{t.title}</EventText>
                      </To>
                      {!isDraft(t) && <TaskMore task={t} />}
                    </span>
                  ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function EventEditor({ event, date, onClose, onChanged }: { event?: CalendarEvent; date: string; onClose: () => void; onChanged: () => void }) {
  const { act, data } = useApp();
  const local = event && !event.all_day ? zonedParts(new Date(event.start), data.tz) : null;
  const startDate = event ? (local?.date ?? event.start.slice(0, 10)) : date;
  const startMinutes = event && !event.all_day ? Math.round((Date.parse(event.end) - Date.parse(event.start)) / 60_000) : 60;
  const [title, setTitle] = useState(event?.title ?? "");
  const [day, setDay] = useState(startDate);
  const [time, setTime] = useState(event ? (local?.time ?? "") : "09:00");
  const [minutes, setMinutes] = useState(startMinutes);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const ok = event
      ? await act(() =>
          updateEventAction(event.id, {
            ...(title.trim() !== event.title ? { title: title.trim() } : {}),
            ...(day !== startDate ? { date: day } : {}),
            ...(time && time !== local?.time ? { start_time: time } : {}),
            ...(time && minutes !== startMinutes ? { duration_minutes: minutes } : {}),
          }),
        )
      : await act(() => createEventAction({ title: title.trim(), date: day, start_time: time || null, duration_minutes: time ? minutes : undefined }), { sound: "add" });
    if (ok) onChanged();
  };

  return (
    <form className="editor" onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <MentionField aria-label="Event" placeholder="What's happening" value={title} onValue={setTitle} required maxLength={300} autoFocus />
      <div className="grid">
        <Labeled label="Day">
          <DayField label="Day" value={day} none={null} onChange={(d) => d && setDay(d)} />
        </Labeled>
        <Labeled label={event?.all_day ? "Time (all day now)" : "Time"}>
          <TimeField label="Time" value={time || null} none={local ? null : "All day"} empty="All day" onChange={(t) => setTime(t ?? "")} />
        </Labeled>
        <Labeled label="Minutes">
          <input className="field" type="number" min={5} max={1440} step={5} value={minutes} disabled={!time} onChange={(e) => setMinutes(Number(e.target.value))} />
        </Labeled>
      </div>
      {event && (event.location || event.description || daysBetween(event.start.slice(0, 10), event.end.slice(0, 10)) > 1) && (
        <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{[event.when, event.location, event.description].filter(Boolean).join("\n")}</p>
      )}
      <div className="between">
        <span className="row">
          <button className="btn strong">OK</button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          {event?.link && (
            <a href={event.link} target="_blank" rel="noopener noreferrer">
              Open in Google Calendar
            </a>
          )}
        </span>
        {event && (
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (await act(() => deleteEventAction(event.id), { sound: "remove" })) onChanged();
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
