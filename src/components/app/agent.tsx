"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { loadActionsAction, revertActionAction } from "@/app/actions/activity";
import { messageAgentAction } from "@/app/actions/messages";
import { completeTaskAction, createTaskAction } from "@/app/actions/tasks";
import { draftLine, draftTask, isDraft } from "@/lib/changes";
import type { ActionRow } from "@/lib/dashboard-types";
import { relativeTime } from "@/lib/format";
import { readCommand } from "@/lib/agent-command";
import { placeLabel } from "@/lib/filing";
import { play } from "@/lib/sounds";
import { useApp } from "./context";
import { Linked, MentionField } from "./mentions";
import { To } from "./nav";

// The instant-message window. One stream holds what your agent did, what you
// did, and what you said to each other, and every change has an Undo.

const ONLINE_MS = 15 * 60_000;
const NOT_UNDOABLE = new Set(["message", "reply_to_owner"]);

export function AgentWindow() {
  const { data, agent, nowMs, act, place } = useApp();
  const [older, setOlder] = useState<ActionRow[]>([]);
  const [more, setMore] = useState(true);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);

  const bot = data.bots.find((b) => b.is_coordinator) ?? data.bots[0];
  const seen = data.bots.map((b) => b.last_seen_at).filter((s): s is string => !!s).sort().at(-1);
  const online = !!seen && nowMs - Date.parse(seen) < ONLINE_MS;
  const me = data.profile.display_name?.trim().split(/\s+/)[0] || "You";

  const lines = useMemo(() => {
    const ids = new Set(data.actions.map((a) => a.id));
    return [...data.actions, ...older.filter((a) => !ids.has(a.id))].reverse();
  }, [data.actions, older]);

  // Stay at the newest line, and make a sound when it is an agent's.
  const newest = data.actions[0];
  const last = useRef(newest?.id);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    if (newest && last.current !== newest.id && newest.actor_kind === "bot") play("message");
    last.current = newest?.id;
  }, [newest]);

  const wasOnline = useRef(online);
  useEffect(() => {
    if (wasOnline.current !== online) play(online ? "arrive" : "leave");
    wasOnline.current = online;
  }, [online]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const said = text.trim();
    if (!said) return;
    setText("");
    setStatus(null);
    const projects = data.areas.areas.flatMap((a) => (a.archived_at ? [] : a.projects.filter((p) => !p.archived_at)));
    const cmd = readCommand(said, {
      today: data.today,
      tasks: data.openTasks.map((t) => ({ id: t.id, title: t.title, place: placeLabel(place(t)) })),
      areas: data.areas.areas.filter((a) => !a.archived_at),
      projects: [...projects, ...data.areas.unsorted.filter((p) => !p.archived_at)],
    });
    if (cmd.do === "complete") {
      await act(() => completeTaskAction(cmd.id), { op: { type: "done", id: cmd.id }, sound: "done" });
      return;
    }
    if (cmd.do === "create") {
      await act(() => createTaskAction(cmd.input), { op: { type: "add-tasks", tasks: [draftTask(data.userId, cmd.input)] }, sound: "add" });
      return;
    }
    const res = await act(() => messageAgentAction(said), { op: { type: "add-line", line: draftLine(data.userId, said) }, sound: "send" });
    if (!res) return setText((now) => now || said);
    setStatus(res.delivered ? null : bot ? `${agent} will see this next time they check in.` : "No agent is connected yet, so this waits here.");
  };

  const loadOlder = async () => {
    const before = lines[0]?.created_at;
    if (!before) return;
    const rows = await act(() => loadActionsAction({ before, limit: 60 }), { sound: "click" });
    if (!rows) return;
    setOlder((o) => [...o, ...rows]);
    setMore(rows.length === 60);
  };

  return (
    <aside className="up agent" aria-label={agent}>
      <h2>{!bot ? "No agent yet" : online ? `${agent} is online` : seen ? `${agent} was here ${relativeTime(seen, nowMs)}` : `${agent} is away`}</h2>
      <div className="in log" ref={log} tabIndex={0} role="log" aria-label="What happened">
        {more && data.actions.length >= 100 && (
          <button type="button" className="link" onClick={() => void loadOlder()}>
            Earlier
          </button>
        )}
        {!bot && (
          <div>
            Connect Claude, ChatGPT or any MCP agent and it can run all of this for you. What it does shows up here, with an Undo.
            <p style={{ margin: "8px 0 0" }}>
              <To view={{ k: "connect" }} className="btn strong">
                Connect your agent
              </To>
            </p>
          </div>
        )}
        {lines.map((l) => (
          <LogLine key={l.id} line={l} me={me} />
        ))}
      </div>
      {status && (
        <div role="status" style={{ padding: "0 4px" }}>
          {status}
        </div>
      )}
      <form className="say" onSubmit={send}>
        <MentionField aria-label={`Tell ${agent}`} placeholder={bot ? `Tell ${agent}` : "done laundry"} value={text} onValue={setText} maxLength={2000} />
        <button className="btn strong">Send</button>
      </form>
    </aside>
  );
}

/** Something said, not something done. */
export const isTalk = (line: ActionRow) => NOT_UNDOABLE.has(line.tool);

export function UndoButton({ line }: { line: ActionRow }) {
  const { act } = useApp();
  const [busy, setBusy] = useState(false);
  if (isDraft(line)) return null;
  if (line.reverted_at) return <span>undone</span>;
  if (!line.entity_id) return null;
  const undo = async () => {
    setBusy(true);
    await act(() => revertActionAction(line.id), { op: { type: "revert", lines: [line] }, sound: "undo" });
    setBusy(false);
  };
  return (
    <button type="button" className="btn small" disabled={busy} aria-label={`Undo: ${line.summary}`} onClick={() => void undo()}>
      Undo
    </button>
  );
}

function LogLine({ line, me }: { line: ActionRow; me: string }) {
  const { data, nowMs } = useApp();
  const isBot = line.actor_kind === "bot";
  const name = isBot ? (line.bot?.name ?? "Agent") : line.actor_kind === "user" ? me : "Hyperpolymath";
  const when = new Date(line.created_at).toLocaleString("en-US", { timeZone: data.tz, dateStyle: "medium", timeStyle: "short" });
  return (
    <div title={`${when} (${relativeTime(line.created_at, nowMs)})`}>
      <b className={isBot ? "bot" : "you"}>{name}:</b> <Linked text={line.summary} />
      {!isTalk(line) && (
        <div className="call">
          <span>{line.tool}</span>
          <UndoButton line={line} />
        </div>
      )}
    </div>
  );
}
