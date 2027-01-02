"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPersonAction, deletePersonAction, deleteRefAction, getTaskAction, getThoughtAction, mentionsAction, updatePersonAction } from "@/app/actions/people";
import { newPerson } from "@/lib/changes";
import type { Capture, Person, Task } from "@/lib/dashboard-types";
import { dueLabel, relativeTime, shortDate } from "@/lib/format";
import type { TargetType } from "@/lib/mentions";
import type { MentionRow } from "@/server/links";
import type { SearchHit } from "@/server/search";
import { Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { ConfirmButton, Labeled, useHiddenSave } from "./fields";
import { KIND, Linked, MentionField, type Kind } from "./mentions";
import { To, leave, type View } from "./nav";
import { Missing } from "./places";
import { TaskRow } from "./tasks";
import { Post } from "./feed";

// People, and the pages for single things: a person, a file, a task, a
// thought. Each ends with everything that points at it.

const QUIET_MS = 30 * 24 * 3_600_000;

export function PeoplePage() {
  const { data, nowMs } = useApp();
  const [archived, setArchived] = useState(false);
  const count = new Map<string, number>();
  const last = new Map<string, string>();
  for (const l of data.links) {
    if (l.target_type !== "person") continue;
    count.set(l.target_id, (count.get(l.target_id) ?? 0) + 1);
    if (l.created_at > (last.get(l.target_id) ?? "")) last.set(l.target_id, l.created_at);
  }
  const when = (p: Person) => last.get(p.id) ?? p.created_at;
  const people = data.people.filter((p) => !p.archived_at).sort((a, b) => when(b).localeCompare(when(a)));
  const away = people.filter((p) => nowMs - Date.parse(when(p)) > QUIET_MS);
  const around = people.filter((p) => !away.includes(p));
  const old = data.people.filter((p) => p.archived_at);
  const row = (p: Person) => {
    const n = count.get(p.id) ?? 0;
    return (
      <li key={p.id} className="between">
        <span className="row">
          <Glyph name="face" tint={KIND.person.tint} size={26} />
          <To view={{ k: "person", id: p.id }}>{p.name}</To>
        </span>
        <span className="quiet">{n ? `${n} ${n === 1 ? "mention" : "mentions"}, last ${relativeTime(last.get(p.id), nowMs)}` : "no mentions yet"}</span>
      </li>
    );
  };

  return (
    <>
      <div className="head">
        <div>
          <Glyph name="people" tint={KIND.person.tint} size={54} />
          <h1>People</h1>
        </div>
      </div>
      <hr />
      {people.length === 0 && (
        <p>
          Write <code>@Name</code> in any task, thought, note or event. They show up here, with everything you wrote about them.
        </p>
      )}
      {around.length > 0 && <ul className="lines">{around.map(row)}</ul>}
      {away.length > 0 && (
        <>
          <h2>Been a while</h2>
          <ul className="lines">{away.map(row)}</ul>
        </>
      )}
      <div style={{ paddingTop: 12 }}>
        <NewPerson />
      </div>
      {old.length > 0 && (
        <p>
          <button type="button" className="link" aria-expanded={archived} onClick={() => setArchived(!archived)}>
            {archived ? "Hide" : "Show"} archived ({old.length})
          </button>
        </p>
      )}
      {archived && <ul className="lines">{old.map(row)}</ul>}
    </>
  );
}

function NewPerson() {
  const { act, data } = useApp();
  const [name, setName] = useState("");
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        const person = newPerson(data.userId, name.trim());
        const known = data.people.some((p) => p.name.toLowerCase() === person.name.toLowerCase());
        setName("");
        const saved = await act(() => createPersonAction({ name: person.name }, person.id), { op: known ? undefined : { type: "add-person", person }, sound: "add" });
        if (!saved) setName((now) => now || person.name);
      }}
    >
      <input className="field" aria-label="New person" placeholder="New person" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="off" />
      <button className="btn">Add</button>
    </form>
  );
}

export function PersonPage({ id }: { id: string }) {
  const { data } = useApp();
  const [editing, setEditing] = useState(false);
  const person = data.people.find((p) => p.id === id);
  if (!person) return <Missing what="person" />;
  return (
    <>
      <div>
        <To view={{ k: "people" }}>People</To>
      </div>
      <div className="head">
        <div>
          <Glyph name="face" tint={KIND.person.tint} size={54} />
          <h1>{person.name}</h1>
        </div>
        <button type="button" className="link" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          Edit
        </button>
      </div>
      {(person.email || person.archived_at) && (
        <div>
          {person.email && <a href={`mailto:${person.email}`}>{person.email}</a>}
          {person.archived_at && <span className="quiet"> Archived</span>}
        </div>
      )}
      {editing && <PersonEditor person={person} onClose={() => setEditing(false)} />}
      <hr />
      {person.notes && !editing && (
        <p style={{ whiteSpace: "pre-wrap" }}>
          <Linked text={person.notes} source={person.id} />
        </p>
      )}
      <LinkedFrom key={person.name} type="person" id={id} name={person.name} />
    </>
  );
}

function PersonEditor({ person, onClose }: { person: Person; onClose: () => void }) {
  const { act, data } = useApp();
  const [name, setName] = useState(person.name);
  const [email, setEmail] = useState(person.email ?? "");
  const [notes, setNotes] = useState(person.notes ?? "");
  const [hidden, hideAndSave] = useHiddenSave(onClose);
  const save = (e: FormEvent) => {
    e.preventDefault();
    const patch = { name: name.trim(), email: email.trim() || null, notes: notes.trim() || null };
    void hideAndSave(() => act(() => updatePersonAction(person.id, patch), { op: { type: "edit-person", id: person.id, patch } }));
  };
  const archive = () =>
    void hideAndSave(() =>
      act(() => updatePersonAction(person.id, { archived: !person.archived_at }), { op: { type: "edit-person", id: person.id, patch: { archived_at: person.archived_at ? null : data.nowIso } } }),
    );
  if (hidden) return null;
  return (
    <form className="editor" onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <Labeled label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus />
      </Labeled>
      <Labeled label="Email">
        <input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="off" />
      </Labeled>
      <Labeled label="Notes">
        <MentionField multiline rows={4} value={notes} onValue={setNotes} maxLength={10_000} />
      </Labeled>
      <div className="between">
        <span className="row">
          <button className="btn strong">OK</button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </span>
        <span className="row">
          <button type="button" className="btn" onClick={archive}>
            {person.archived_at ? "Bring back" : "Archive"}
          </button>
          <ConfirmButton
            label="Delete"
            ask="Delete them? What you wrote stays."
            onYes={() => {
              leave({ k: "person", id: person.id });
              void act(() => deletePersonAction(person.id), { op: { type: "drop-item", list: "people", id: person.id }, sound: "remove" });
            }}
          />
        </span>
      </div>
    </form>
  );
}

/** A saved Drive file, email or web page. */
export function RefPage({ id }: { id: string }) {
  const { data, act } = useApp();
  const ref = data.refs.find((r) => r.id === id);
  if (!ref) return <Missing what="link" />;
  const kind = KIND[ref.kind === "link" ? "ref" : (ref.kind as Kind)];
  return (
    <>
      <div className="head">
        <div>
          <Glyph name={kind.icon} tint={kind.tint} size={54} />
          <h1>{ref.title}</h1>
        </div>
      </div>
      {ref.detail && <div className="quiet">{ref.detail}</div>}
      <hr />
      <div className="row">
        <a className="btn strong" href={ref.url} target="_blank" rel="noopener noreferrer">
          Open it
        </a>
        <button
          type="button"
          className="btn"
          onClick={() => {
            leave({ k: "ref", id: ref.id });
            void act(() => deleteRefAction(ref.id), { op: { type: "drop-item", list: "refs", id: ref.id }, sound: "remove" });
          }}
        >
          Forget it
        </button>
      </div>
      <LinkedFrom type="ref" id={id} />
    </>
  );
}

/** Something from the page's own data, or fetched when it is too old to be there. */
function useOne<T>(here: T | undefined, fetch: () => Promise<{ ok: true; data: T } | { ok: false }>) {
  const [far, setFar] = useState<T | null | undefined>(undefined);
  const missing = here === undefined;
  useEffect(() => {
    if (!missing) return;
    let live = true;
    void fetch().then(
      (r) => live && setFar(r.ok ? r.data : null),
      () => live && setFar(null),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one fetch for each page opened
  }, [missing]);
  return here ?? far;
}

const Waiting = () => <p className="dots">Looking</p>;

export function TaskPage({ id }: { id: string }) {
  const { data, place } = useApp();
  const task = useOne<Task>([...data.openTasks, ...data.doneTasks].find((t) => t.id === id), () => getTaskAction(id));
  if (task === undefined) return <Waiting />;
  if (!task) return <Missing what="task" />;
  return (
    <>
      <Crumbs at={place(task)} />
      <div className="big" style={{ paddingTop: 8 }}>
        <TaskRow task={task} startOpen />
      </div>
      <LinkedFrom type="task" id={id} />
    </>
  );
}

export function ThoughtPage({ id }: { id: string }) {
  const { data, place } = useApp();
  const c = useOne<Capture>([...data.captures, ...data.resurfaced].find((x) => x.id === id), () => getThoughtAction(id));
  if (c === undefined) return <Waiting />;
  if (!c) return <Missing what="thought" />;
  return (
    <>
      <Crumbs at={place(c)} />
      <div className="head">
        <h1>A thought</h1>
      </div>
      <hr />
      <div className="feed">
        <Post c={c} startOpen />
      </div>
    </>
  );
}

function Crumbs({ at }: { at: { area: { id: string; name: string } | null; project: { id: string; name: string } | null } }) {
  return (
    <div>
      <To view={{ k: "home" }}>Home</To>
      {at.area && (
        <>
          {" "}
          &gt; <To view={{ k: "area", id: at.area.id }}>{at.area.name}</To>
        </>
      )}
      {at.project && (
        <>
          {" "}
          &gt; <To view={{ k: "project", id: at.project.id }}>{at.project.name}</To>
        </>
      )}
    </div>
  );
}

function rowOf(m: MentionRow): { kind: Kind; view: View } {
  switch (m.type) {
    case "task":
    case "project":
    case "person":
      return { kind: m.type, view: { k: m.type, id: m.id } };
    case "capture":
      return { kind: "thought", view: { k: "thought", id: m.id } };
    case "capture_comment":
      return { kind: "thought", view: { k: "thought", id: m.capture_id ?? m.id } };
    case "day_note":
      return { kind: "day", view: { k: "day", id: m.date! } };
    case "event":
      return { kind: "day", view: m.date ? { k: "day", id: m.date } : { k: "calendar" } };
  }
}

/** Where a search result opens. */
export function hitView(h: SearchHit): { kind: Kind; view: View } {
  if (h.type === "capture" || h.type === "capture_comment") return { kind: "thought", view: { k: "thought", id: h.id } };
  if (h.type === "day_note") return { kind: "day", view: { k: "day", id: h.date! } };
  if (h.type === "habit") return { kind: "task", view: h.parent_id ? { k: "area", id: h.parent_id } : { k: "today" } };
  return { kind: h.type, view: { k: h.type, id: h.id } };
}

/** Everything that points at this, and for a person, where the name shows up without an @. */
export function LinkedFrom({ type, id, name }: { type: TargetType; id: string; name?: string }) {
  const { data } = useApp();
  const [found, setFound] = useState<{ linked: MentionRow[]; named: SearchHit[] } | null>(null);
  // Read again whenever the links to this change.
  const mark = data.links.filter((l) => l.target_id === id).map((l) => l.id).join();
  useEffect(() => {
    if (!mark && !name) return;
    let live = true;
    void mentionsAction(type, id, name).then(
      (r) => live && setFound(r.ok ? r.data : { linked: [], named: [] }),
      () => live && setFound({ linked: [], named: [] }),
    );
    return () => {
      live = false;
    };
  }, [type, id, name, mark]);

  const linked = mark ? (found?.linked ?? []) : [];
  const map = (
    <p>
      <To view={{ k: "map", id }}>See it on the map</To>
    </p>
  );
  if (!mark && !name) return map;
  return (
    <section>
      <h2>Linked here</h2>
      {!found && <Waiting />}
      {found && linked.length === 0 && (
        <p className="quiet">
          Nothing yet. Write <code>@{name ?? "its name"}</code> anywhere to link it.
        </p>
      )}
      <Rows rows={linked.map((m) => ({ key: m.type + m.id, title: m.title, date: m.date, done: m.done, ...rowOf(m) }))} today={data.today} />
      {!!found?.named.length && (
        <>
          <h2>Also says {name}</h2>
          <Rows rows={found.named.map((h) => ({ key: h.type + h.id, title: h.title, date: h.date, done: h.type === "task" && h.done, ...hitView(h) }))} today={data.today} />
        </>
      )}
      {map}
    </section>
  );
}

function Rows({ rows, today }: { rows: { key: string; title: string; date: string | null; done?: boolean; kind: Kind; view: View }[]; today: string }) {
  if (!rows.length) return null;
  return (
    <ul className="lines">
      {rows.map((r) => (
        <li key={r.key} className="between" style={{ flexWrap: "nowrap" }}>
          <span className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start", minWidth: 0 }}>
            <Glyph name={KIND[r.kind].icon} tint={KIND[r.kind].tint} size={22} />
            <span style={r.done ? { textDecoration: "line-through" } : undefined}>
              <To view={r.view}>{r.title.split("\n")[0]}</To>
            </span>
          </span>
          {r.date && <span className="quiet" style={{ whiteSpace: "nowrap" }}>{r.kind === "task" && !r.done ? dueLabel(r.date, today) : shortDate(r.date)}</span>}
        </li>
      ))}
    </ul>
  );
}
