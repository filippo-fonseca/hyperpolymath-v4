"use client";

import { useState, type FormEvent } from "react";
import { addCommentAction, deleteCommentAction, listCommentsAction } from "@/app/actions/capture-comments";
import {
  convertCaptureAction,
  createCaptureAction,
  deleteCaptureAction,
  editCaptureAction,
  fileCaptureAction,
  markCaptureSeenAction,
  resurfaceCaptureAction,
} from "@/app/actions/captures";
import { messageAgentAction } from "@/app/actions/messages";
import type { Capture, CaptureComment } from "@/lib/dashboard-types";
import { instantLabel } from "@/lib/format";
import { addDays, zonedToUtc } from "@/lib/time";
import type { Schedule } from "@/lib/schedule";
import { useApp } from "./context";
import { Linked, MentionField, Openable } from "./mentions";
import { Labeled, OneLine, PlaceSelect, placeIds, placeValue } from "./fields";

const DAY = 24 * 60;

/** A thought: read it, file it, make it a task, or have it come back later. */
export function ThoughtRow({ c, back, startOpen = false }: { c: Capture; back?: boolean; startOpen?: boolean }) {
  const { act, agent, data } = useApp();
  const [open, setOpen] = useState(startOpen);
  const loose = !c.project_id && !c.area_id;
  const hasAgent = data.bots.length > 0;

  return (
    <div>
      <div className="between" style={{ padding: "3px 0", flexWrap: "nowrap", alignItems: "baseline" }}>
        <span style={{ minWidth: 0, overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
          <Openable text={c.content.length > 280 && !open ? `${c.content.slice(0, 280)}...` : c.content} source={c.id} open={open} onToggle={() => setOpen(!open)} />
          {c.comment_count > 0 && <span className="quiet"> ({c.comment_count})</span>}
        </span>
        {back ? (
          <button type="button" className="link" style={{ whiteSpace: "nowrap" }} onClick={() => void act(() => markCaptureSeenAction(c.id))}>
            Seen it
          </button>
        ) : (
          loose &&
          hasAgent && (
            <button
              type="button"
              className="link"
              style={{ whiteSpace: "nowrap" }}
              onClick={() => void act(() => messageAgentAction(`File this thought where it belongs, or make it a task if it is one: "${c.content.slice(0, 1500)}"`), { sound: "send" })}
            >
              {agent}, file this
            </button>
          )
        )}
      </div>
      {open && <ThoughtEditor c={c} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ThoughtEditor({ c, onClose }: { c: Capture; onClose: () => void }) {
  const { act, data } = useApp();
  const [content, setContent] = useState(c.content);
  const [place, setPlace] = useState(placeValue(c));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const text = content.trim();
    if (text !== c.content && !(await act(() => editCaptureAction(c.id, text)))) return;
    if (place !== placeValue(c) && !(await act(() => fileCaptureAction(c.id, placeIds(place))))) return;
    onClose();
  };

  const comeBack = (v: string) => {
    const morning = (days: number) => zonedToUtc(addDays(data.today, days), "09:00", data.tz).toISOString();
    const once = (days: number): Schedule => ({ type: "once", date: addDays(data.today, days), time: "09:00" });
    if (v === "never") return void act(() => resurfaceCaptureAction(c.id, null));
    if (v === "tomorrow") return void act(() => resurfaceCaptureAction(c.id, once(1)));
    if (v === "week") return void act(() => resurfaceCaptureAction(c.id, once(7)));
    if (v === "month") return void act(() => resurfaceCaptureAction(c.id, once(30)));
    if (v === "weekly") return void act(() => resurfaceCaptureAction(c.id, { type: "interval", every_minutes: 7 * DAY }, morning(7)));
  };

  return (
    <div className="editor" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form className="stack" onSubmit={save}>
        <MentionField multiline aria-label="Thought" rows={3} value={content} onValue={setContent} required maxLength={20000} autoFocus />
        <div className="grid">
          <Labeled label="Lives in">
            <PlaceSelect value={place} onChange={setPlace} />
          </Labeled>
          <Labeled label={c.resurface_next_at ? `Comes back ${instantLabel(c.resurface_next_at, data.tz, data.today)}` : "Comes back"}>
            <select className="field" value="" onChange={(e) => comeBack(e.target.value)}>
              <option value="">{c.resurface_next_at ? "Change" : "Never"}</option>
              <option value="tomorrow">Tomorrow</option>
              <option value="week">In a week</option>
              <option value="month">In a month</option>
              <option value="weekly">Every week</option>
              {c.resurface_next_at && <option value="never">Never</option>}
            </select>
          </Labeled>
        </div>
        <div className="between">
          <span className="row">
            <button className="btn strong">OK</button>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn" onClick={() => void act(() => convertCaptureAction(c.id), { op: { type: "drop-capture", id: c.id }, sound: "add" })}>
              Make it a task
            </button>
          </span>
          <button type="button" className="btn" onClick={() => void act(() => deleteCaptureAction(c.id), { op: { type: "drop-capture", id: c.id }, sound: "remove" })}>
            Delete
          </button>
        </div>
      </form>
      <Replies captureId={c.id} count={c.comment_count} />
    </div>
  );
}

function Replies({ captureId, count }: { captureId: string; count: number }) {
  const { act } = useApp();
  const [replies, setReplies] = useState<CaptureComment[] | null>(null);
  const load = async () => {
    const r = await act(() => listCommentsAction(captureId), { sound: null });
    if (r) setReplies(r);
  };
  if (!replies) {
    return (
      <button type="button" className="link" onClick={() => void load()}>
        {count ? `Show replies (${count})` : "Reply"}
      </button>
    );
  }
  return (
    <div className="stack">
      {replies.length > 0 && (
        <ul className="lines">
          {replies.map((r) => (
            <li key={r.id} className="between">
              <span>
                <b>{r.bot?.name ?? "You"}:</b> <Linked text={r.content} source={r.id} />
              </span>
              <button type="button" className="btn small" onClick={async () => (await act(() => deleteCommentAction(r.id), { sound: "remove" })) && void load()}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <OneLine
        label="Reply"
        button="Reply"
        onSubmit={async (t) => {
          const ok = await act(() => addCommentAction(captureId, t), { sound: "send" });
          if (ok) await load();
          return ok;
        }}
      />
    </div>
  );
}

export function NewThought({ place }: { place?: { project?: string; area?: string } }) {
  const { act } = useApp();
  return <OneLine label="New thought" button="Jot down" onSubmit={(t) => act(() => createCaptureAction(t, null, place?.project ?? null, null, place?.area ?? null), { sound: "add" })} />;
}
