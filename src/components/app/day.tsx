"use client";

import { Suspense, use, useEffect, useState } from "react";
import { listEventsAction } from "@/app/actions/calendar";
import { getDayAction, writeDayNoteAction } from "@/app/actions/people";
import type { CalendarEvent } from "@/lib/dashboard-types";
import { longDate, weekdayName } from "@/lib/format";
import { addDays, isLocalDate } from "@/lib/time";
import { Glyph } from "../ui/glyph";
import { eventsOn } from "./calendar";
import { useApp } from "./context";
import { drop, opens } from "./drag";
import { Linked, MentionField } from "./mentions";
import { To } from "./nav";
import { EventText, eventLook } from "./pill";
import { TaskRow, byDue } from "./tasks";

// A page for each date: what was on, what got done, what you thought, and a
// note to write in.

type Day = Extract<Awaited<ReturnType<typeof getDayAction>>, { ok: true }>["data"];

export function DayPage({ date }: { date: string }) {
  const { data, act } = useApp();
  const [day, setDay] = useState<Day | null>(null);
  const latest = data.actions[0]?.id;
  const ok = isLocalDate(date);
  useEffect(() => {
    if (!ok) return;
    let live = true;
    void act(() => getDayAction(date), { sound: null }).then((d) => live && d && setDay(d));
    return () => {
      live = false;
    };
  }, [act, date, latest, ok]);

  if (!ok) return <p>That isn&apos;t a date.</p>;
  const due = data.openTasks.filter((t) => t.due_date === date).sort(byDue);
  return (
    <>
      <div className="row">
        <To view={{ k: "day", id: addDays(date, -1) }} {...drop("day", addDays(date, -1))} {...opens}>Day before</To>
        {date !== data.today && <To view={{ k: "day", id: data.today }} {...drop("day", data.today)} {...opens}>Today</To>}
        <To view={{ k: "day", id: addDays(date, 1) }} {...drop("day", addDays(date, 1))} {...opens}>Day after</To>
      </div>
      <div className="head">
        <div>
          <Glyph name="calendar" tint={date === data.today ? "#ffee00" : "#fff"} size={54} />
          <h1>
            {weekdayName(date)}, {longDate(date)}
          </h1>
        </div>
      </div>
      <hr />
      {day ? <Note key={date} date={date} saved={day.note ?? ""} /> : <p className="dots">Opening</p>}
      <Suspense fallback={null}>
        <Events date={date} />
      </Suspense>
      {due.length > 0 && (
        <section>
          <h2>{date < data.today ? "Was due" : "Due"}</h2>
          {due.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        </section>
      )}
      {!!day?.finished_tasks.length && (
        <section>
          <h2>Finished</h2>
          <ul>
            {day.finished_tasks.map((t) => (
              <li key={t.id}>
                <To view={{ k: "task", id: t.id }}>{t.title}</To>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!day?.captures.length && (
        <section>
          <h2>Thoughts</h2>
          <ul>
            {day.captures.map((c) => (
              <li key={c.id}>
                <To view={{ k: "thought", id: c.id }}>{c.content.split("\n")[0].slice(0, 200)}</To>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Note({ date, saved }: { date: string; saved: string }) {
  const { act } = useApp();
  const [text, setText] = useState(saved);
  const [writing, setWriting] = useState(!saved);
  // What an agent adds shows up, unless you are in the middle of writing.
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) {
    setSeen(saved);
    if (text === seen) {
      setText(saved);
      if (saved) setWriting(false);
    }
  }
  const save = async () => {
    if (text.trim() === saved.trim()) return setWriting(!saved);
    if (await act(() => writeDayNoteAction(date, text))) setWriting(!text.trim());
  };
  if (!writing) {
    return (
      <div className="note">
        <p style={{ whiteSpace: "pre-wrap" }}>
          <Linked text={saved || text} />
        </p>
        <button type="button" className="link" onClick={() => setWriting(true)}>
          Edit
        </button>
      </div>
    );
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <MentionField
        multiline
        rows={5}
        aria-label="Note for the day"
        placeholder="How was it? @ links people and projects."
        value={text}
        onValue={setText}
        maxLength={50_000}
        autoFocus={!!saved}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
        }}
      />
      <span>
        <button className="btn strong">Save</button>
      </span>
    </form>
  );
}

function Events({ date }: { date: string }) {
  const { calendar, data } = useApp();
  const loaded = use(calendar);
  const [far, setFar] = useState<{ date: string; events: CalendarEvent[] } | null>(null);
  const near = date >= loaded.from && date <= loaded.to;
  const connected = loaded.accounts.length > 0;
  useEffect(() => {
    if (near || !connected) return;
    let live = true;
    void listEventsAction(date, date).then((r) => live && r.ok && setFar({ date, events: r.data }));
    return () => {
      live = false;
    };
  }, [near, connected, date]);
  const events = eventsOn(near ? loaded.events : far?.date === date ? far.events : [], date, data.tz);
  if (!events.length) return null;
  return (
    <section>
      <h2>On the calendar</h2>
      <div className="pills">
        {events.map(({ e, time }) => (
          <span key={e.id} {...eventLook(e)}>
            <EventText time={time}>
              <Linked text={e.title} source={e.id} />
            </EventText>
          </span>
        ))}
      </div>
    </section>
  );
}
