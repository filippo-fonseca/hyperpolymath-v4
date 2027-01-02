"use client";

import { Suspense, use } from "react";
import type { Task } from "@/lib/dashboard-types";
import { Mailbox } from "../ui/glyph";
import { eventsOn } from "./calendar";
import { useApp } from "./context";
import { drop } from "./drag";
import { NewHabit, useHabitToggle } from "./habits";
import { EventMore } from "./more";
import { To } from "./nav";
import { AreaPill, EventText, ProjectPill, eventLook } from "./pill";
import { AllReminders } from "./reminders";
import { Late, Picks } from "./week";
import { NewTask, TaskRow, byDue, finishedToday } from "./tasks";

export function Today() {
  const { data } = useApp();
  const due = data.openTasks.filter((t) => t.due_date && t.due_date <= data.today).sort(byDue);
  const done = finishedToday(data);
  const habits = data.habits.filter((h) => h.scheduled_today);
  const toggle = useHabitToggle();

  return (
    <>
      <div className="head">
        <div>
          <Mailbox full={due.length > 0} />
          <h1>{due.length ? `You've got ${due.length} ${due.length === 1 ? "task" : "tasks"}` : done.length ? "All done today" : "Nothing due today"}</h1>
        </div>
      </div>
      <hr />
      <Suspense fallback={null}>
        <TodayEvents />
      </Suspense>
      <Late tasks={due.filter((t) => t.due_date! < data.today)} />
      <Grouped tasks={[...due, ...done]} />
      {data.habits.length > 0 && (
        <div className="pale row" style={{ margin: "10px 0" }}>
          <b>Habits</b>
          {habits.map((h) => (
            <label key={h.id} className="pill toggle">
              <input type="checkbox" checked={h.today_progress >= 3} onChange={(e) => toggle(h, data.today, e.target.checked)} />
              {h.name}
            </label>
          ))}
          {habits.length === 0 && <span>None today.</span>}
        </div>
      )}
      <div className="big" style={{ paddingTop: 8 }}>
        <NewTask due={data.today} />
      </div>
      <Picks />
      <div className="row" style={{ paddingTop: 10, gap: 20 }}>
        <To view={{ k: "week" }}>Your week</To>
        <To view={{ k: "day", id: data.today }}>Write about today</To>
        <NewHabit />
      </div>
      <AllReminders />
    </>
  );
}

function TodayEvents() {
  const { calendar, data } = useApp();
  const events = eventsOn(use(calendar).events, data.today, data.tz);
  if (!events.length) return null;
  return (
    <div className="pills" role="group" aria-label="On the calendar">
      {events.map(({ e, time }) => (
        <span key={e.id} className="with-more" data-menu="">
          <To view={{ k: "calendar" }} {...eventLook(e)}>
            <EventText time={time}>{e.title}</EventText>
          </To>
          <EventMore e={e} date={data.today} />
        </span>
      ))}
    </div>
  );
}

/** Tasks under a link to where each one lives, in the order they come. */
export function Grouped({ tasks }: { tasks: Task[] }) {
  const { place } = useApp();
  const groups = new Map<string, Task[]>();
  for (const t of tasks) {
    const p = place(t);
    const key = p.project?.id ?? p.area?.id ?? "";
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return (
    <div className="big">
      {[...groups].map(([key, ts]) => {
        const p = place(ts[0]);
        return (
          <section key={key} style={{ padding: "6px 0" }} {...(p.project ? drop("project", p.project.id) : p.area ? drop("area", p.area.id) : drop("none"))}>
            <h3>{p.project ? <ProjectPill project={p.project} area={p.area?.id} /> : p.area ? <AreaPill id={p.area.id} name={p.area.name} /> : "Not filed"}</h3>
            {ts.map((t) => (
              <TaskRow key={t.id} task={t} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
