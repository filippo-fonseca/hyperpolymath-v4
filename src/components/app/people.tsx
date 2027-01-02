"use client";

import { useEffect, useState } from "react";
import { createPersonAction, getTaskAction, getThoughtAction, mentionsAction } from "@/app/actions/people";
import { newPerson } from "@/lib/changes";
import type { Capture, Person, Ref, Task } from "@/lib/dashboard-types";
import { relativeTime, shortDate } from "@/lib/format";
import type { TargetType } from "@/lib/mentions";
import type { MentionRow } from "@/server/links";
import type { SearchHit } from "@/server/search";
import { Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { EditText, Prop, VALUE } from "./inline";
import { KIND, type Kind } from "./mentions";
import { PersonMore, RefMore, useEditPerson, useRenameRef } from "./more";
import { To, type View } from "./nav";
import { DuePill, Pill, tinted } from "./pill";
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
      <li key={p.id} className="between" data-menu="">
        <span className="row">
          <To view={{ k: "person", id: p.id }} className="pill big-pill" style={tinted(KIND.person.tint)}>
            {p.name}
          </To>
        </span>
        <span className="quiet">{n ? `${n} ${n === 1 ? "mention" : "mentions"}, last ${relativeTime(last.get(p.id), nowMs)}` : "no mentions yet"}</span>
        <PersonMore person={p} />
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
  const person = data.people.find((p) => p.id === id);
  return person ? <OnePerson person={person} /> : <Missing what="person" />;
}

function OnePerson({ person }: { person: Person }) {
  const edit = useEditPerson(person);
  return (
    <>
      <div>
        <To view={{ k: "people" }}>People</To>
      </div>
      <div className="head" data-menu="">
        <div>
          <Glyph name="face" tint={KIND.person.tint} size={54} />
          <EditText as="h1" plain label="Name" value={person.name} required maxLength={120} onSave={(name) => edit({ name })} />
          <PersonMore person={person} />
        </div>
        {person.archived_at && <Pill>Archived</Pill>}
      </div>
      <div className="props">
        <Prop label="Email">
          <EditText plain className={VALUE} label="Email" placeholder="Add an email" value={person.email ?? ""} maxLength={200} onSave={(t) => edit({ email: t || null })} />
          {person.email && <a href={`mailto:${person.email}`}>Write</a>}
        </Prop>
      </div>
      <EditText multiline label="Notes" placeholder="Anything worth remembering" value={person.notes ?? ""} source={person.id} maxLength={10_000} onSave={(t) => edit({ notes: t || null })} />
      <hr />
      <LinkedFrom key={person.name} type="person" id={person.id} name={person.name} />
    </>
  );
}

/** A saved Drive file, email or web page. */
export function RefPage({ id }: { id: string }) {
  const { data } = useApp();
  const r = data.refs.find((x) => x.id === id);
  return r ? <OneRef r={r} /> : <Missing what="link" />;
}

function OneRef({ r }: { r: Ref }) {
  const kind = KIND[r.kind === "link" ? "ref" : (r.kind as Kind)];
  return (
    <>
      <div className="head" data-menu="">
        <div>
          <Glyph name={kind.icon} tint={kind.tint} size={54} />
          <EditText as="h1" plain label="Title" value={r.title} required maxLength={300} onSave={useRenameRef(r)} />
          <RefMore r={r} />
        </div>
      </div>
      {r.detail && <div className="quiet">{r.detail}</div>}
      <hr />
      <div className="row">
        <a className="btn strong" href={r.url} target="_blank" rel="noopener noreferrer">
          Open it
        </a>
      </div>
      <LinkedFrom type="ref" id={r.id} />
    </>
  );
}

/** Something from the page's own data, or fetched when it is too old to be there. */
function useOne<T>(here: T | undefined, fetch: () => Promise<{ ok: true; data: T } | { ok: false }>) {
  const [far, setFar] = useState<T | null | undefined>(undefined);
  const missing = here === undefined;
  // Read again after every change, so an edit to something old shows too.
  const latest = useApp().data.actions[0]?.id;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one fetch for each page and change
  }, [missing, latest]);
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
      <Rows rows={linked.map((m) => ({ key: m.type + m.id, title: m.title, date: m.date, done: m.done, ...rowOf(m) }))} />
      {!!found?.named.length && (
        <>
          <h2>Also says {name}</h2>
          <Rows rows={found.named.map((h) => ({ key: h.type + h.id, title: h.title, date: h.date, done: h.type === "task" && h.done, ...hitView(h) }))} />
        </>
      )}
      {map}
    </section>
  );
}

function Rows({ rows }: { rows: { key: string; title: string; date: string | null; done?: boolean; kind: Kind; view: View }[] }) {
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
          {r.date && (r.kind === "task" && !r.done ? <DuePill date={r.date} /> : <Pill className="due">{shortDate(r.date)}</Pill>)}
        </li>
      ))}
    </ul>
  );
}
