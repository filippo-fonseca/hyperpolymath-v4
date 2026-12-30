"use client";

import { useEffect, useState } from "react";
import { acknowledgeRemindersAction, completeTaskAction, snoozeReminderAction } from "@/app/actions/tasks";
import { dueReminders } from "@/lib/due";
import { play } from "@/lib/sounds";
import { useApp } from "./context";

/**
 * Reminders that come due while the app is open pop up, agent or no agent.
 * One gets a small box. Several share one box, so a backlog never has to be
 * closed one at a time.
 */
export function DueReminder() {
  const { data, nowMs, act } = useApp();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const due = dueReminders(data.reminders, nowMs, hidden);
  const newest = due.at(-1)?.id;
  useEffect(() => {
    if (newest) play("message");
  }, [newest]);
  if (!due.length) return null;

  type Due = (typeof due)[number];
  const text = (r: Due) => r.message ?? r.task?.title ?? "Something is due";
  const ok = (ids: string[]) => void act(() => acknowledgeRemindersAction(ids), { op: { type: "drop-reminders", ids }, sound: "click" });
  const done = (taskId: string) => void act(() => completeTaskAction(taskId), { op: { type: "done", id: taskId }, sound: "done" });
  const close = () => setHidden(new Set([...hidden, ...due.map((r) => r.id)]));
  const one = due.length === 1 ? due[0] : null;

  return (
    <div className="win alert due" role="alertdialog" aria-label="Reminder" onKeyDown={(e) => e.key === "Escape" && close()}>
      <h2 className="bar">
        <span>{one ? "Reminder" : `${due.length} reminders`}</span>
        <button type="button" className="btn small" aria-label="Close for now" title="Close for now" onClick={close}>
          X
        </button>
      </h2>
      {one ? (
        <div className="body">
          <b>{text(one)}</b>
          <span className="row">
            {one.task_id && (
              <button type="button" className="btn strong" onClick={() => done(one.task_id!)}>
                Done
              </button>
            )}
            <button type="button" className="btn" onClick={() => ok([one.id])}>
              OK
            </button>
            <button type="button" className="btn" onClick={() => void act(() => snoozeReminderAction(one.id, 60), { op: { type: "drop-reminders", ids: [one.id] }, sound: "click" })}>
              In 1 hour
            </button>
          </span>
        </div>
      ) : (
        <div className="body">
          <ul>
            {due.map((r) => (
              <li key={r.id}>
                <span>{text(r)}</span>
                <span className="row">
                  {r.task_id && (
                    <button type="button" className="btn small strong" aria-label={`Done: ${text(r)}`} onClick={() => done(r.task_id!)}>
                      Done
                    </button>
                  )}
                  <button type="button" className="btn small" aria-label={`OK: ${text(r)}`} onClick={() => ok([r.id])}>
                    OK
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <span className="row">
            <button type="button" className="btn strong" onClick={() => ok(due.map((r) => r.id))}>
              OK to all {due.length}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
