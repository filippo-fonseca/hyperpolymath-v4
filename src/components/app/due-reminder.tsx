"use client";

import { useEffect } from "react";
import { cancelReminderAction, completeTaskAction, snoozeReminderAction } from "@/app/actions/tasks";
import { nextFire, scheduleSchema } from "@/lib/schedule";
import { play } from "@/lib/sounds";
import { useApp } from "./context";

const MAX_SNOOZE_MIN = 7 * 24 * 60;

/** A reminder that comes due while the app is open pops up, agent or no agent. */
export function DueReminder() {
  const { data, nowMs, act } = useApp();
  const due = data.reminders.find((r) => r.next_fire_at && Date.parse(r.next_fire_at) <= nowMs && r.task?.status !== "done");
  const id = due?.id;
  useEffect(() => {
    if (id) play("message");
  }, [id]);
  if (!due) return null;

  const ok = () => {
    const schedule = scheduleSchema.safeParse(due.schedule).data;
    const next = schedule && schedule.type !== "once" ? nextFire(schedule, new Date(), data.tz) : null;
    // A repeating reminder waits for its next time. A single one is finished.
    if (!next) return void act(() => cancelReminderAction(due.id), { sound: "click" });
    const minutes = Math.min(MAX_SNOOZE_MIN, Math.max(5, Math.ceil((next.getTime() - Date.now()) / 60_000)));
    void act(() => snoozeReminderAction(due.id, minutes), { sound: "click" });
  };

  return (
    <div className="win alert" role="alertdialog" aria-label="Reminder">
      <h2 className="bar">Reminder</h2>
      <div className="body" style={{ flexDirection: "column", alignItems: "stretch" }}>
        <b style={{ fontSize: 18 }}>{due.message ?? due.task?.title ?? "Something is due"}</b>
        <span className="row">
          {due.task_id && (
            <button type="button" className="btn strong" onClick={() => void act(() => completeTaskAction(due.task_id!), { op: { type: "done", id: due.task_id! }, sound: "done" })}>
              Done
            </button>
          )}
          <button type="button" className="btn" onClick={ok}>
            OK
          </button>
          <button type="button" className="btn" onClick={() => void act(() => snoozeReminderAction(due.id, 60), { sound: "click" })}>
            In 1 hour
          </button>
        </span>
      </div>
    </div>
  );
}
