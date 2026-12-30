"use client";

import { useSyncExternalStore } from "react";
import { awaySince, clearAway, watchAway } from "@/lib/away";
import { relativeTime } from "@/lib/format";
import { play } from "@/lib/sounds";
import { useApp } from "./context";
import { UndoButton, isTalk } from "./agent";
import { Linked } from "./mentions";

const SHOWN = 8;

/** The note on the home page: what agents did since you were last here, each with an Undo. */
export function WhileAway() {
  const { data, nowMs } = useApp();
  const since = useSyncExternalStore(watchAway, awaySince, () => null);
  if (!since) return null;
  const done = data.actions.filter((a) => a.actor_kind === "bot" && a.created_at > since && !isTalk(a));
  if (!done.length) return null;
  const who = [...new Set(done.map((a) => a.bot?.name ?? "Your agent"))].join(" and ");
  return (
    <section className="pale away">
      <div className="between">
        <b>
          While you were away, {who} did {done.length === 1 ? "1 thing" : `${done.length} things`}
        </b>
        <button
          type="button"
          className="btn small strong"
          onClick={() => {
            play("click");
            clearAway();
          }}
        >
          OK
        </button>
      </div>
      <ul className="lines">
        {done.slice(0, SHOWN).map((a) => (
          <li key={a.id} className="between">
            <span>
              <Linked text={a.summary} /> <span className="quiet">{relativeTime(a.created_at, nowMs)}</span>
            </span>
            <UndoButton line={a} />
          </li>
        ))}
      </ul>
      {done.length > SHOWN && <span className="quiet">And {done.length - SHOWN} more in the agent window.</span>}
    </section>
  );
}
