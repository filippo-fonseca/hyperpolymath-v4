"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import type { CalendarData, DashboardData } from "@/lib/dashboard-types";
import { targetsOf } from "./mentions";
import type { Result } from "@/app/actions/run";
import { stepHistoryAction } from "@/app/actions/activity";
import { reduce, type Op } from "@/lib/changes";
import { placer, type Place } from "@/lib/filing";
import type { Target } from "@/lib/mentions";
import { play, type SoundName } from "@/lib/sounds";
import { historyOf, nameOf } from "@/lib/undo";

/** Undo and redo of what you did, each with the name of the change, or null with nothing to do. */
type History = { undo: string | null; redo: string | null; step: (way: "undo" | "redo") => Promise<string | null> };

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
  history: History;
  /** True until every change of yours is saved and on the page. */
  busy: boolean;
};

const Ctx = createContext<AppApi | null>(null);

export function useApp(): AppApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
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
  const [busy, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const nowMs = useNow(saved.nowIso);

  const alert = useCallback((text: string) => {
    play("error");
    setNotice(text);
  }, []);

  /** Whether the log on the page is missing a change that is still being saved. */
  const behind = useRef(false);
  useEffect(() => {
    if (!busy) behind.current = false;
  }, [busy]);
  const act = useCallback(
    <T,>(run: () => Promise<Result<T>>, { op, sound = "save", step = false }: ActOpts & { step?: boolean } = {}) =>
      new Promise<T | null>((resolve) => {
        startTransition(async () => {
          if (!step) behind.current = true;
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
    [apply, alert, startTransition],
  );

  // Changes that could not be taken back. The next press goes past them.
  const [stuck, setStuck] = useState<string[]>([]);
  const past = useMemo(() => historyOf(data.actions, stuck), [data.actions, stuck]);
  const stepBack = useCallback(
    async (way: "undo" | "redo") => {
      const next = past[way].at(-1);
      // A change still being saved is not in the log yet, and the server knows
      // which one comes last. Otherwise show the result right away.
      const sure = !behind.current;
      if (!next && sure) return null;
      const res = await act(() => stepHistoryAction(way, stuck), { op: next && sure ? { type: "revert", lines: [...next.lines].reverse() } : undefined, sound: "undo", step: true });
      if (!res) return null;
      if (res.why) {
        setStuck((s) => [...s, ...res.stuck]);
        alert(res.why);
      }
      return res.did;
    },
    [past, stuck, act, alert],
  );
  const history = useMemo<History>(() => {
    const name = (way: "undo" | "redo") => {
      const line = past[way].at(-1)?.lines.at(-1);
      return line ? nameOf(line.summary) : null;
    };
    return { undo: name("undo"), redo: name("redo"), step: stepBack };
  }, [past, stepBack]);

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
      history,
      busy,
    }),
    [data, targets, calendar, nowMs, act, alert, history, busy],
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
