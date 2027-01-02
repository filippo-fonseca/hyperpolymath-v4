"use client";

import type { Task } from "@/lib/dashboard-types";
import { dayLabel, shortDate, weekdayName } from "@/lib/format";
import { picksFor, weekOf } from "@/lib/plan";
import { rescheduleTasksAction } from "@/app/actions/tasks";
import { addDays } from "@/lib/time";
import { Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { dueInput, useEditTask } from "./more";
import { To } from "./nav";
import { ProjectPill } from "./pill";
import { TaskRow } from "./tasks";

// Planning a day and looking back at a week.

/** Everything late, moved in one click. One undo puts it all back. */
export function Late({ tasks }: { tasks: Task[] }) {
  const { act, data } = useApp();
  if (!tasks.length) return null;
  const move = (due_date: string) => {
    const ids = tasks.slice(0, 200).map((t) => t.id);
    void act(() => rescheduleTasksAction(ids, due_date), { op: { type: "edit-tasks", ids, patch: { due_date } } });
  };
  return (
    <div className="pale row" role="group" aria-label="Late tasks">
      <b>{tasks.length} late</b>
      <button type="button" className="btn small" onClick={() => move(data.today)}>
        Move to today
      </button>
      <button type="button" className="btn small" onClick={() => move(addDays(data.today, 1))}>
        Move to tomorrow
      </button>
    </div>
  );
}

/** A few tasks worth pulling into today. */
export function Picks() {
  const { data } = useApp();
  const picks = picksFor(data.openTasks, data.today);
  if (!picks.length) return null;
  return (
    <section aria-label="Good for today">
      <h2>Good for today</h2>
      {picks.map((t) => (
        <TaskRow key={t.id} task={t} extra={<ToToday task={t} />} />
      ))}
    </section>
  );
}

function ToToday({ task }: { task: Task }) {
  const { data } = useApp();
  const edit = useEditTask(task);
  return (
    <button type="button" className="btn small" aria-label={`Do today: ${task.title}`} onClick={() => void edit(dueInput(data.today))}>
      + Today
    </button>
  );
}

export function WeekPage() {
  const { data } = useApp();
  const projects = [...data.areas.areas.filter((a) => !a.archived_at).flatMap((a) => a.projects), ...data.areas.unsorted];
  const week = weekOf({ open: data.openTasks, done: data.doneTasks, projects }, data.today, data.tz);
  const count = week.days.reduce((n, d) => n + d.done.length, 0);
  const most = Math.max(1, ...week.days.map((d) => d.done.length));
  const ahead = [...new Set(week.ahead.map((t) => t.due_date!))];

  return (
    <>
      <div className="head">
        <div>
          <Glyph name="calendar" tint="#8be08b" size={54} />
          <h1>{count ? `You finished ${count} ${count === 1 ? "task" : "tasks"} this week` : "Your week"}</h1>
        </div>
      </div>
      <p className="quiet">
        {shortDate(week.from)} to {shortDate(week.to)}. Repeating tasks aren&apos;t counted.
      </p>
      <div className="bars">
        {week.days.map((d) => (
          <To key={d.date} view={{ k: "day", id: d.date }} label={`${weekdayName(d.date)}: ${d.done.length} finished`}>
            <span className="bar" style={{ height: `${(d.done.length / most) * 100}px` }} />
            <b>{d.done.length}</b>
            {d.date === data.today ? "Today" : weekdayName(d.date).slice(0, 3)}
          </To>
        ))}
      </div>
      {week.late.length > 0 && (
        <section>
          <h2>Slipped</h2>
          <Late tasks={week.late} />
          {week.late.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        </section>
      )}
      <section>
        <h2>Next 7 days</h2>
        {ahead.length === 0 && <p>Nothing is due.</p>}
        {ahead.map((date) => (
          <div key={date}>
            <h3>{dayLabel(date, data.today)}</h3>
            {week.ahead
              .filter((t) => t.due_date === date)
              .map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
          </div>
        ))}
      </section>
      {week.quiet.length > 0 && (
        <section>
          <h2>Gone quiet</h2>
          <p className="quiet">Nothing has changed in these for two weeks or more.</p>
          <ul className="lines">
            {week.quiet.map(({ project, since }) => (
              <li key={project.id}>
                <ProjectPill project={project} area={project.area_id} /> <span className="quiet">since {shortDate(since)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
