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
import { Linked } from "./mentions";
import { EventMore } from "./more";
import { EditText } from "./inline";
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
  // The note isn't part of the page's own data, so what you wrote shows from here until it is.
  const [mine, setMine] = useState<{ over: string; text: string } | null>(null);
  const text = mine?.over === saved ? mine.text : saved;
  return (
    <EditText
      multiline
      className="note"
      label="Note for the day"
      placeholder="How was it? Click to write. @ links people and projects."
      value={text}
      maxLength={50_000}
      onSave={async (next) => {
        setMine({ over: saved, text: next });
        const ok = await act(() => writeDayNoteAction(date, next));
        if (ok === null) setMine(null);
        return ok;
      }}
    />
  );
}

function Events({ date }: { date: string }) {
  const { calendar, data } = useApp();
  const loaded = use(calendar);
  const [far, setFar] = useState<{ date: string; events: CalendarEvent[] } | null>(null);
  const [again, setAgain] = useState(0);
  const near = date >= loaded.from && date <= loaded.to;
  const connected = loaded.accounts.length > 0;
  useEffect(() => {
    if (near || !connected) return;
    let live = true;
    void listEventsAction(date, date).then((r) => live && r.ok && setFar({ date, events: r.data }));
    return () => {
      live = false;
    };
  }, [near, connected, date, again]);
  const events = eventsOn(near ? loaded.events : far?.date === date ? far.events : [], date, data.tz);
  if (!events.length) return null;
  return (
    <section>
      <h2>On the calendar</h2>
      <div className="pills">
        {events.map(({ e, time }) => (
          <span key={e.id} className="with-more" data-menu="">
            <span {...eventLook(e)}>
              <EventText time={time}>
                <Linked text={e.title} source={e.id} />
              </EventText>
            </span>
            <EventMore e={e} date={date} onChanged={() => setAgain((n) => n + 1)} />
          </span>
        ))}
      </div>
    </section>
  );
}
