"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { addCommentAction, deleteCommentAction, listCommentsAction } from "@/app/actions/capture-comments";
import { convertCaptureAction, createCaptureAction, markCaptureSeenAction } from "@/app/actions/captures";
import { messageAgentAction } from "@/app/actions/messages";
import { NAMED_COLORS } from "@/lib/area-icons";
import { initialsOf } from "@/lib/avatar";
import { draftCapture, draftLine, isDraft } from "@/lib/changes";
import type { Capture, CaptureComment } from "@/lib/dashboard-types";
import { authorOf, feedPosts, splitUrls, type FeedTab } from "@/lib/feed";
import { instantLabel, pluralize, relativeTime } from "@/lib/format";
import { play } from "@/lib/sounds";
import { Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { drag } from "./drag";
import { OneLine, PlaceSelect, placeIds } from "./fields";
import { MentionField, MentionLink, useParts } from "./mentions";
import { To, leave } from "./nav";
import { AreaPill, ProjectPill } from "./pill";
import { ComeBack, ThoughtEditor } from "./thoughts";

// Every quick thought as a post in one timeline: write on top, newest first,
// with the replies you and your agents leave under each one.

/** How many thoughts the page loads (see src/app/page.tsx). */
const LOADED = 200;
const LONG = 560;

const ICONS = {
  reply: "M4 4h16v12h-9l-5 5v-5H4z",
  back: "M4 11V7h13M14 3l4 4-4 4M20 13v4H7M10 21l-4-4 4-4",
  task: "M4 4h16v16H4zM8 12l3 3 5-7",
  edit: "M4 20l1-5L16 4l4 4L9 19z",
};

/** "2h" rather than "2h ago", so the line fits on a phone. */
const ago = (iso: string, nowMs: number) => relativeTime(iso, nowMs).replace(" ago", "");

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

type Writer = { name: string; avatar_color: string } | null;

function Face({ bot }: { bot: Writer }) {
  const { data } = useApp();
  if (bot) {
    return (
      <span className="face" style={{ background: NAMED_COLORS[bot.avatar_color] }} aria-hidden="true">
        {initialsOf(bot.name)}
      </span>
    );
  }
  const { avatar_url, display_name } = data.profile;
  return (
    <span className="face" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {avatar_url ? <img src={avatar_url} alt="" /> : initialsOf(display_name) || <Glyph name="face" tint="#ffee00" size={30} />}
    </span>
  );
}

/** Text with its mentions and web addresses as links. */
function PostText({ text, source }: { text: string; source: string }) {
  return useParts(text, source).map((p, i) =>
    p.target ? (
      <MentionLink key={i} text={p.text} target={p.target} />
    ) : (
      splitUrls(p.text).map((s, j) =>
        s.url ? (
          <a key={`${i}.${j}`} href={s.url} target="_blank" rel="noopener noreferrer">
            {s.text.replace(/^https?:\/\/(www\.)?/, "")}
          </a>
        ) : (
          s.text
        ),
      )
    ),
  );
}

export function FeedPage() {
  const { data } = useApp();
  const [tab, setTab] = useState<FeedTab>("all");
  const posts = feedPosts(data.captures, data.resurfaced, tab);
  const back = data.resurfaced.length;
  const tabs: [FeedTab, string][] = [
    ["all", "Everything"],
    ["loose", "Not filed"],
    ["back", back ? `Back again (${back})` : "Back again"],
  ];
  return (
    <>
      <h1 className="sr">Feed</h1>
      <div className="feed">
        <div className="feed-tabs" role="group" aria-label="Show">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => {
                play("click");
                setTab(k);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {tab !== "back" && <Composer />}
        {posts.map((c) => (
          <Post key={c.id} c={c} />
        ))}
        {posts.length === 0 && (
          <div className="feed-empty quiet">
            {tab === "back" ? "Nothing has come back. Use Bring back on a post to see it again later." : tab === "loose" ? "Everything is filed." : "Your first thought goes here."}
          </div>
        )}
        {tab !== "back" && data.captures.length >= LOADED && <div className="feed-empty quiet">These are your newest {LOADED}. Find has the older ones.</div>}
      </div>
    </>
  );
}

function Composer() {
  const { act, data } = useApp();
  const [text, setText] = useState("");
  const [place, setPlace] = useState("");
  const post = async () => {
    const t = text.trim();
    if (!t) return;
    const at = placeIds(place);
    setText("");
    const saved = await act(() => createCaptureAction(t, null, at.project, null, at.area), {
      op: { type: "add-capture", capture: draftCapture(data.userId, t, at) },
      sound: "add",
    });
    if (!saved) setText((now) => now || t);
  };
  return (
    <form
      className="composer"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void post();
      }}
    >
      <Face bot={null} />
      <div>
        <MentionField
          multiline
          rows={2}
          aria-label="New thought"
          placeholder="What's on your mind?"
          value={text}
          onValue={setText}
          maxLength={20000}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
            e.preventDefault();
            void post();
          }}
        />
        <div className="between">
          <PlaceSelect value={place} onChange={setPlace} none="Not filed" />
          <button className="send" disabled={!text.trim()}>
            Post
          </button>
        </div>
      </div>
    </form>
  );
}

export function Post({ c, startOpen = false }: { c: Capture; startOpen?: boolean }) {
  const { act, agent, data, nowMs, place } = useApp();
  const [thread, setThread] = useState(startOpen);
  const [editing, setEditing] = useState(false);
  const [whole, setWhole] = useState(startOpen);
  const { bot, via } = authorOf(c.source, data.bots);
  const at = place(c);
  const draft = isDraft(c);
  const long = !whole && c.content.length > LONG;
  const askToFile = () => {
    const text = `File this thought where it belongs, or make it a task if it is one: "${c.content.slice(0, 1500)}"`;
    void act(() => messageAgentAction(text), { op: { type: "add-line", line: draftLine(data.userId, text) }, sound: "send" });
  };

  const toTask = () => {
    leave({ k: "thought", id: c.id });
    void act(() => convertCaptureAction(c.id), { op: { type: "drop-capture", id: c.id }, sound: "add" });
  };

  return (
    <article className="post" {...(draft ? {} : drag("thought", c.id, c.content.split("\n")[0].slice(0, 120)))}>
      <Face bot={bot} />
      <div>
        {c.resurfaced_at && (
          <div className="back">
            <span>Back again</span>
            <button type="button" className="link" onClick={() => void act(() => markCaptureSeenAction(c.id), { op: { type: "seen", id: c.id } })}>
              Seen it
            </button>
          </div>
        )}
        <div className="who">
          <b>{bot?.name ?? (data.profile.display_name?.trim() || "You")}</b>
          {draft ? (
            <span className="quiet">Posting</span>
          ) : (
            <To view={{ k: "thought", id: c.id }} className="quiet">
              {ago(c.created_at, nowMs)}
              {via && ` via ${via}`}
            </To>
          )}
          {at.project ? (
            <ProjectPill project={at.project} area={at.area?.id} />
          ) : at.area ? (
            <AreaPill id={at.area.id} name={at.area.name} />
          ) : (
            !draft &&
            data.bots.length > 0 && (
              <button type="button" className="pill bot" onClick={askToFile}>
                {agent}, file this
              </button>
            )
          )}
        </div>
        {editing ? (
          <ThoughtEditor c={c} bare onClose={() => setEditing(false)} />
        ) : (
          <div className="text">
            <PostText text={long ? `${c.content.slice(0, LONG).trimEnd()}...` : c.content} source={c.id} />
            {long && (
              <>
                {" "}
                <button type="button" className="link" onClick={() => setWhole(true)}>
                  Show more
                </button>
              </>
            )}
          </div>
        )}
        {!draft && !editing && (
          <div className="acts">
            <button type="button" className="act" aria-expanded={thread} aria-label={c.comment_count ? pluralize(c.comment_count, "reply", "replies") : "Reply"} onClick={() => setThread(!thread)}>
              <Icon name="reply" />
              {c.comment_count > 0 && <span>{c.comment_count}</span>}
              <span className="word">{c.comment_count === 0 ? "Reply" : c.comment_count === 1 ? "reply" : "replies"}</span>
            </button>
            <span className={`act${c.resurface_next_at ? " on" : ""}`} title={c.resurface_next_at ? `Comes back ${instantLabel(c.resurface_next_at, data.tz, data.today)}` : undefined}>
              <Icon name="back" />
              <span className="word">{c.resurface_next_at ? "Coming back" : "Bring back"}</span>
              <ComeBack c={c} className="" label={c.resurface_next_at ? `Comes back ${instantLabel(c.resurface_next_at, data.tz, data.today)}` : "Bring back"} />
            </span>
            <button type="button" className="act" aria-label="Make it a task" onClick={toTask}>
              <Icon name="task" />
              <span className="word">Make it a task</span>
            </button>
            <button type="button" className="act" aria-label="Edit" onClick={() => setEditing(true)}>
              <Icon name="edit" />
              <span className="word">Edit</span>
            </button>
          </div>
        )}
        {!draft && thread && <Thread c={c} />}
      </div>
    </article>
  );
}

function Thread({ c }: { c: Capture }) {
  const { act, data, nowMs } = useApp();
  const [replies, setReplies] = useState<CaptureComment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { id, comment_count: count } = c;

  // Also when the count changes, which is how a reply from elsewhere shows up.
  useEffect(() => {
    let live = true;
    void listCommentsAction(id).then(
      (r) => {
        if (!live) return;
        setFailed(!r.ok);
        if (r.ok) setReplies(r.data);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [id, count]);

  const recount = (n: number) => ({ type: "edit-capture", id, patch: { comment_count: Math.max(0, n) } }) as const;

  const reply = async (text: string) => {
    const at = new Date().toISOString();
    const draft: CaptureComment = { id: `draft-${at}`, user_id: data.userId, capture_id: id, content: text, author_kind: "user", bot_id: null, bot: null, created_at: at, updated_at: at, deleted_at: null };
    setReplies((now) => [...(now ?? []), draft]);
    const saved = await act(() => addCommentAction(id, text), { op: recount(count + 1), sound: "send" });
    setReplies((now) => {
      const rest = (now ?? []).filter((r) => r.id !== draft.id);
      return saved && !rest.some((r) => r.id === saved.id) ? [...rest, saved] : rest;
    });
    return saved;
  };

  const remove = async (r: CaptureComment) => {
    setReplies((now) => (now ?? []).filter((x) => x.id !== r.id));
    const gone = await act(() => deleteCommentAction(r.id), { op: recount(count - 1), sound: "remove" });
    if (!gone) setReplies((now) => [...(now ?? []).filter((x) => x.id !== r.id), r].sort((a, b) => a.created_at.localeCompare(b.created_at)));
  };

  return (
    <div className="thread" data-no-drag="">
      {replies === null && count > 0 && (failed ? <p className="quiet">Couldn&apos;t load the replies. Close them and try again.</p> : <p className="quiet dots">Opening</p>)}
      {replies?.map((r) => (
        <div key={r.id} className="post">
          <Face bot={r.bot} />
          <div>
            <div className="who">
              <b>{r.bot?.name ?? (data.profile.display_name?.trim() || "You")}</b>
              <span className="quiet">{isDraft(r) ? "Sending" : ago(r.created_at, nowMs)}</span>
              {!isDraft(r) && (
                <button type="button" className="link quiet" onClick={() => void remove(r)}>
                  Delete
                </button>
              )}
            </div>
            <div className="text">
              <PostText text={r.content} source={r.id} />
            </div>
          </div>
        </div>
      ))}
      <OneLine label="Post your reply" button="Reply" onSubmit={reply} />
    </div>
  );
}
