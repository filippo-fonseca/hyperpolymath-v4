"use client";

import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useOptimistic, useState, type ReactNode } from "react";
import type { CalendarData, DashboardData, Task } from "@/lib/dashboard-types";
import { targetsOf } from "./mentions";
import type { Result } from "@/app/actions/run";
import { withoutReminders } from "@/lib/due";
import { placer, type Place } from "@/lib/filing";
import type { Target } from "@/lib/mentions";
import { play, type SoundName } from "@/lib/sounds";

/** A change shown right away, before the server confirms it. */
export type Op =
  | { type: "done" | "reopen" | "drop"; id: string }
  | { type: "edit"; id: string; patch: Partial<Task> }
  | { type: "habit"; id: string; date: string; progress: number }
  | { type: "drop-capture"; id: string }
  | { type: "drop-suggestion"; id: string }
  | { type: "drop-reminders"; ids: string[] };

type ActOpts = { op?: Op; sound?: SoundName | null };

type AppApi = {
  data: DashboardData;
  calendar: Promise<CalendarData>;
  nowMs: number;
  /** The main agent's name, or "Agent" before one connects. */
  agent: string;
  /** Everything an @ can point at. */
  targets: Target[];
  place: (item: { project_id: string | null; area_id?: string | null }) => Place;
  /** Run a server action: optimistic change, sound, and an alert if it fails. */
  act: <T>(run: () => Promise<Result<T>>, opts?: ActOpts) => Promise<T | null>;
  alert: (text: string) => void;
};

const Ctx = createContext<AppApi | null>(null);

export function useApp(): AppApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

export function reduce(d: DashboardData, op: Op): DashboardData {
  switch (op.type) {
    case "done": {
      const t = d.openTasks.find((x) => x.id === op.id);
      if (!t) return d;
      return {
        ...d,
        openTasks: d.openTasks.filter((x) => x.id !== op.id),
        doneTasks: [{ ...t, status: "done", completed_at: d.nowIso }, ...d.doneTasks],
        doneCount: d.doneCount + 1,
        reminders: withoutReminders(d.reminders, { taskId: op.id }),
      };
    }
    case "reopen": {
      const t = d.doneTasks.find((x) => x.id === op.id);
      if (!t) return d;
      return {
        ...d,
        doneTasks: d.doneTasks.filter((x) => x.id !== op.id),
        openTasks: [...d.openTasks, { ...t, status: "todo", completed_at: null }],
        doneCount: Math.max(0, d.doneCount - 1),
      };
    }
    case "drop":
      return { ...d, openTasks: d.openTasks.filter((t) => t.id !== op.id), doneTasks: d.doneTasks.filter((t) => t.id !== op.id) };
    case "edit": {
      const patch = (t: Task) => (t.id === op.id ? { ...t, ...op.patch } : t);
      return { ...d, openTasks: d.openTasks.map(patch), doneTasks: d.doneTasks.map(patch) };
    }
    case "habit":
      return {
        ...d,
        habits: d.habits.map((h) =>
          h.id !== op.id
            ? h
            : {
                ...h,
                today_progress: op.date === d.today ? op.progress : h.today_progress,
                week: h.week.map((w) => (w.date === op.date ? { ...w, progress: op.progress } : w)),
              },
        ),
      };
    case "drop-capture":
      return { ...d, captures: d.captures.filter((c) => c.id !== op.id), resurfaced: d.resurfaced.filter((c) => c.id !== op.id) };
    case "drop-reminders":
      return { ...d, reminders: withoutReminders(d.reminders, { ids: op.ids }) };
    case "drop-suggestion":
      return { ...d, suggestions: d.suggestions.filter((s) => s.id !== op.id) };
  }
}

/** Ticking clock that starts at the server's time so the first render matches. */
function useNow(initialIso: string) {
  const [now, setNow] = useState(() => Date.parse(initialIso));
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = window.setTimeout(tick, 0);
    const i = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(i);
    };
  }, []);
  return now;
}

export function AppProvider({ data: saved, calendar, children }: { data: DashboardData; calendar: Promise<CalendarData>; children: ReactNode }) {
  const [data, apply] = useOptimistic(saved, reduce);
  const [notice, setNotice] = useState<string | null>(null);
  const nowMs = useNow(saved.nowIso);

  const alert = useCallback((text: string) => {
    play("error");
    setNotice(text);
  }, []);

  const act = useCallback(
    <T,>(run: () => Promise<Result<T>>, { op, sound = "save" }: ActOpts = {}) =>
      new Promise<T | null>((resolve) => {
        startTransition(async () => {
          if (op) apply(op);
          if (sound) play(sound);
          try {
            const res = await run();
            if (!res.ok) alert(res.error);
            resolve(res.ok ? res.data : null);
          } catch {
            alert(
              navigator.onLine === false ? "You're offline, so that didn't save. Try again once you're back." : "Couldn't reach the server. Check your connection.",
            );
            resolve(null);
          }
        });
      }),
    [apply, alert],
  );

  const targets = useMemo(() => targetsOf(data), [data]);
  const value = useMemo<AppApi>(
    () => ({
      data,
      calendar,
      nowMs,
      agent: (data.bots.find((b) => b.is_coordinator) ?? data.bots[0])?.name ?? "Agent",
      targets,
      place: placer(data.areas),
      act,
      alert,
    }),
    [data, targets, calendar, nowMs, act, alert],
  );

  return (
    <Ctx value={value}>
      {children}
      {notice && (
        <div className="win alert" role="alert">
          <h2 className="bar">Hold on</h2>
          <div className="body">
            <span>{notice}</span>
            <button type="button" className="btn" autoFocus onClick={() => setNotice(null)}>
              OK
            </button>
          </div>
        </div>
      )}
    </Ctx>
  );
}
