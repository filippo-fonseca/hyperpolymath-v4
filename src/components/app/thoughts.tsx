"use client";

import { useState, type ReactNode } from "react";
import { addCommentAction, deleteCommentAction, listCommentsAction } from "@/app/actions/capture-comments";
import { createCaptureAction, editCaptureAction, markCaptureSeenAction } from "@/app/actions/captures";
import { messageAgentAction } from "@/app/actions/messages";
import { draftCapture, draftLine, isDraft } from "@/lib/changes";
import type { Capture, CaptureComment } from "@/lib/dashboard-types";
import { instantLabel, pluralize } from "@/lib/format";
import { Drop, List } from "../ui/menu";
import { useApp } from "./context";
import { drag } from "./drag";
import { Linked, Openable } from "./mentions";
import { OneLine } from "./fields";
import { EditText, Prop, VALUE } from "./inline";
import { ThoughtMore, useComeBack, useFileThought } from "./more";
import { PlaceSelect, placeValue } from "./pickers";
import { Pill } from "./pill";

/** A thought: read it, file it, make it a task, or have it come back later. */
export function ThoughtRow({ c, back, startOpen = false }: { c: Capture; back?: boolean; startOpen?: boolean }) {
  const { act, agent, data } = useApp();
  const tell = (text: string) => void act(() => messageAgentAction(text), { op: { type: "add-line", line: draftLine(data.userId, text) }, sound: "send" });
  const [open, setOpen] = useState(startOpen);
  const edit = useEditThought(c);
  const loose = !c.project_id && !c.area_id;
  const hasAgent = data.bots.length > 0;
  if (isDraft(c)) {
    return (
      <div style={{ padding: "3px 0", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
        <Linked text={c.content} /> <span className="quiet">(saving)</span>
      </div>
    );
  }

  return (
    <div>
      <div className="between thought" data-menu="" onKeyDown={(e) => open && e.key === "Escape" && setOpen(false)} style={{ padding: "3px 0", flexWrap: "nowrap", alignItems: "baseline" }} {...drag("thought", c.id, c.content.split("\n")[0].slice(0, 120))}>
        <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
          {open ? (
            <EditText multiline label="Thought" value={c.content} source={c.id} required maxLength={20000} start={!startOpen} onSave={edit} />
          ) : (
            <Openable text={c.content.length > 280 ? `${c.content.slice(0, 280)}...` : c.content} source={c.id} open={open} onToggle={() => setOpen(!open)} />
          )}
          {c.comment_count > 0 && <> <Pill>{pluralize(c.comment_count, "reply", "replies")}</Pill></>}
        </span>
        {back ? (
          <button type="button" className="link" style={{ whiteSpace: "nowrap" }} onClick={() => void act(() => markCaptureSeenAction(c.id), { op: { type: "seen", id: c.id } })}>
            Seen it
          </button>
        ) : (
          loose &&
          hasAgent && (
            <button
              type="button"
              className="link"
              style={{ whiteSpace: "nowrap" }}
              onClick={() => tell(`File this thought where it belongs, or make it a task if it is one: "${c.content.slice(0, 1500)}"`)}
            >
              {agent}, file this
            </button>
          )
        )}
        <ThoughtMore c={c} />
      </div>
      {open && <ThoughtDetails c={c} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function useEditThought(c: Capture) {
  const { act } = useApp();
  return (content: string) => act(() => editCaptureAction(c.id, content), { op: { type: "edit-capture", id: c.id, patch: { content } } });
}

/** Has a thought come back later. */
export function ComeBack({ c, className = VALUE, label = "Comes back", children }: { c: Capture; className?: string; label?: string; children?: ReactNode }) {
  const { data } = useApp();
  const items = useComeBack(c);
  const now = c.resurface_next_at ? instantLabel(c.resurface_next_at, data.tz, data.today) : "Never";
  return (
    <Drop label={`${label}: ${now}`} title={c.resurface_next_at ? `Comes back ${now}` : undefined} className={className} panel={(close) => <List items={items} close={close} find={false} />}>
      {children ?? <span>{now}</span>}
    </Drop>
  );
}

/** Where it lives, when it comes back, and the replies. */
function ThoughtDetails({ c, onClose }: { c: Capture; onClose: () => void }) {
  const file = useFileThought(c);
  return (
    <div className="editor" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="props">
        <Prop label="Lives in">
          <PlaceSelect className={VALUE} value={placeValue(c)} onChange={(v) => void file(v)} />
        </Prop>
        <Prop label="Comes back">
          <ComeBack c={c} />
        </Prop>
      </div>
      <Replies captureId={c.id} count={c.comment_count} />
      <div className="between">
        <span />
        <button type="button" className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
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
  const { act, data } = useApp();
  return (
    <OneLine
      label="New thought"
      button="Jot down"
      onSubmit={(t) =>
        act(() => createCaptureAction(t, null, place?.project ?? null, null, place?.area ?? null), {
          op: { type: "add-capture", capture: draftCapture(data.userId, t, place) },
          sound: "add",
        })
      }
    />
  );
}
