"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createCaptureAction } from "@/app/actions/captures";
import { messageAgentAction } from "@/app/actions/messages";
import { createPersonAction, saveRefAction, searchAction, searchGoogleAction } from "@/app/actions/people";
import { createTaskAction } from "@/app/actions/tasks";
import { draftCapture, draftLine, draftTask, newPerson } from "@/lib/changes";
import type { IconName } from "@/lib/area-icons";
import { best } from "@/lib/find";
import { shortDate } from "@/lib/format";
import { explain, parseQuickAdd, quickTask } from "@/lib/quick-add";
import { play } from "@/lib/sounds";
import type { SearchHit } from "@/server/search";
import { Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { KIND, type Kind } from "./mentions";
import { goTo, type View } from "./nav";
import { hitView } from "./people";

// Command+K: one box that finds anything and does anything. What is already on
// the page shows as you type, then the search index and Google fill in.

const OPEN = "hyperpolymath:palette";
export const openPalette = () => window.dispatchEvent(new Event(OPEN));

type Row = { key: string; group: string; icon: IconName; tint: string; label: string; detail?: string; done?: boolean; run: () => void | Promise<void> };

const SERVER_WAIT_MS = 120;
const GOOGLE_WAIT_MS = 350;

export function Palette({ onGo }: { onGo: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => {
      if (dialog.current?.open) return;
      play("click");
      setOpen(true);
      dialog.current?.showModal();
    };
    const keys = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else show();
    };
    window.addEventListener(OPEN, show);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener(OPEN, show);
      window.removeEventListener("keydown", keys);
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="win palette"
      aria-label="Find or do anything"
      onClose={() => setOpen(false)}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close();
      }}
    >
      {open && <Box onGo={onGo} close={() => dialog.current?.close()} />}
    </dialog>
  );
}

function Box({ onGo, close }: { onGo: () => void; close: () => void }) {
  const { data, act, agent, place } = useApp();
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const [hits, setHits] = useState<{ q: string; hits: SearchHit[] }>({ q: "", hits: [] });
  const [google, setGoogle] = useState<{ q: string; files: { kind: "doc" | "email"; title: string; url: string; detail: string }[]; events: { id: string; title: string; when: string }[] }>({ q: "", files: [], events: [] });
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const q = text.trim();

  useEffect(() => {
    if (!q) return;
    let live = true;
    const near = window.setTimeout(async () => {
      const r = await searchAction(q).catch(() => null);
      if (live && r?.ok) setHits({ q, hits: r.data });
    }, SERVER_WAIT_MS);
    const far = window.setTimeout(async () => {
      if (q.length < 3) return;
      const r = await searchGoogleAction(q, { events: true }).catch(() => null);
      if (live && r?.ok) setGoogle({ q, ...r.data });
    }, GOOGLE_WAIT_MS);
    return () => {
      live = false;
      window.clearTimeout(near);
      window.clearTimeout(far);
    };
  }, [q]);

  const go = (view: View) => () => {
    close();
    onGo();
    play("click");
    goTo(view);
  };

  const rows = useMemo((): Row[] => {
    const kind = (k: Kind) => ({ icon: KIND[k].icon as IconName, tint: KIND[k].tint as string });
    const pages: Row[] = (
      [
        ["Home", "home", "#fff", { k: "home" }],
        ["Feed", "feed", "#9fdcff", { k: "feed" }],
        ["Today", "today", "#ffee00", { k: "today" }],
        ["Your week", "calendar", "#8be08b", { k: "week" }],
        ["Calendar", "calendar", "#fff", { k: "calendar" }],
        ["Write about today", "pencil", "#ffd27a", { k: "day", id: data.today }],
        ["People", "people", "#7fd9c4", { k: "people" }],
        ["Areas", "pencil", "#ffee00", { k: "areas" }],
        ["Map", "map", "#cfe3ff", { k: "map" }],
        ["Settings", "blocks", "#d6d6d6", { k: "settings" }],
        ["Connect your agent", "globe", "#6fa8ff", { k: "connect" }],
      ] as [string, IconName, string, View][]
    ).map(([label, icon, tint, view]) => ({ key: label, group: "Go to", icon, tint, label, run: go(view) }));
    if (!q) return pages;

    const seen = new Set<string>();
    const found: Row[] = [];
    const put = (k: Kind, itemId: string, label: string, view: View, extra: Partial<Row> = {}) => {
      if (seen.has(itemId)) return;
      seen.add(itemId);
      found.push({ key: k + itemId, group: "Yours", ...kind(k), label: label.split("\n")[0].slice(0, 160), run: go(view), ...extra });
    };
    const where = (t: { project_id: string | null; area_id?: string | null }) => {
      const p = place(t);
      return p.project?.name ?? p.area?.name;
    };
    type Local = { k: Kind; id: string; label: string; view: View; detail?: string; done?: boolean };
    const local: Local[] = [
      ...data.areas.areas.map((a): Local => ({ k: "area", id: a.id, label: a.name, view: { k: "area", id: a.id }, done: !!a.archived_at })),
      ...data.people.map((p): Local => ({ k: "person", id: p.id, label: p.name, view: { k: "person", id: p.id }, detail: p.email ?? undefined })),
      ...[...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted].map((p): Local => ({ k: "project", id: p.id, label: p.name, view: { k: "project", id: p.id }, done: !!p.archived_at || p.status === "done" })),
      ...data.openTasks.map((t): Local => ({ k: "task", id: t.id, label: t.title, view: { k: "task", id: t.id }, detail: where(t) })),
      ...data.refs.map((r): Local => ({ k: r.kind === "link" ? "ref" : (r.kind as Kind), id: r.id, label: r.title, view: { k: "ref", id: r.id }, detail: r.detail ?? undefined })),
      ...data.captures.map((c): Local => ({ k: "thought", id: c.id, label: c.content.slice(0, 300), view: { k: "thought", id: c.id }, detail: where(c) })),
      ...data.doneTasks.map((t): Local => ({ k: "task", id: t.id, label: t.title, view: { k: "task", id: t.id }, detail: where(t), done: true })),
    ];
    for (const l of best(local, (x) => x.label, q, 10)) put(l.k, l.id, l.label, l.view, { detail: l.detail, done: l.done });
    // The index also reads notes, replies and everything older. Keep the last answer up while the next one comes.
    const kept = hits.q && (q.startsWith(hits.q) || hits.q.startsWith(q)) ? hits.hits : [];
    for (const h of hits.q === q ? kept : kept.slice(0, 5)) {
      const v = hitView(h);
      const body = h.body && h.body !== h.title && !h.title.startsWith(h.body.slice(0, 40)) ? h.body.split("\n")[0].slice(0, 120) : undefined;
      put(v.kind, h.id, h.title, v.view, { detail: h.type === "day_note" && h.date ? shortDate(h.date) : body, done: h.done });
    }

    const goPages = best(pages, (p) => p.label, q, 3);
    const outside: Row[] =
      google.q === q
        ? [
            ...google.events.map((e): Row => ({ key: e.id, group: "Google", ...kind("day"), label: e.title, detail: e.when, run: go({ k: "calendar" }) })),
            ...google.files
              .filter((f) => !data.refs.some((r) => r.url === f.url))
              .map((f): Row => ({
                key: f.url,
                group: "Google",
                ...kind(f.kind),
                label: f.title,
                detail: f.detail,
                run: () => {
                  close();
                  window.open(f.url, "_blank", "noopener,noreferrer");
                  // Opened once, it is yours to point at.
                  void act(() => saveRefAction(f), { sound: "click" });
                },
              })),
          ]
        : [];

    const projects = [...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted].filter((p) => !p.archived_at);
    const quick = parseQuickAdd(q, { today: data.today, projects });
    const make: Row[] = [
      {
        key: "task",
        group: "Do",
        ...kind("task"),
        label: `New task: ${quick.title || q}`,
        detail: explain(quick, data.today, projects).map((e) => e.label).join(", ") || undefined,
        run: () => {
          close();
          const input = quickTask(quick, q, data.today);
          void act(() => createTaskAction(input), { op: { type: "add-tasks", tasks: [draftTask(data.userId, input)] }, sound: "add" });
        },
      },
      {
        key: "thought",
        group: "Do",
        ...kind("thought"),
        label: `Jot down: ${q}`,
        run: () => {
          close();
          void act(() => createCaptureAction(q), { op: { type: "add-capture", capture: draftCapture(data.userId, q) }, sound: "add" });
        },
      },
      {
        key: "tell",
        group: "Do",
        icon: "mail",
        tint: "#ffee00",
        label: `Tell ${agent}: ${q}`,
        run: () => {
          close();
          void act(() => messageAgentAction(q), { op: { type: "add-line", line: draftLine(data.userId, q) }, sound: "send" });
        },
      },
    ];
    if (q.length <= 60 && !/\d/.test(q) && !data.people.some((p) => p.name.toLowerCase() === q.toLowerCase())) {
      make.push({
        key: "person",
        group: "Do",
        ...kind("person"),
        label: `New person: ${q}`,
        run: async () => {
          close();
          const person = newPerson(data.userId, q);
          const saved = act(() => createPersonAction({ name: q }, person.id), { op: { type: "add-person", person }, sound: "add" });
          goTo({ k: "person", id: person.id });
          const p = await saved;
          // The server may know them already, under an older name.
          if (!p) goTo({ k: "people" });
          else if (p.id !== person.id) goTo({ k: "person", id: p.id });
        },
      });
    }
    return [...goPages, ...found.slice(0, 14), ...outside, ...make];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- go, close and act keep doing the same thing
  }, [q, data, hits, google, agent, place]);

  const active = Math.min(at, rows.length - 1);
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step) {
      e.preventDefault();
      const next = (active + step + rows.length) % rows.length;
      setAt(next);
      list.current?.querySelector(`[data-at="${next}"]`)?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter") {
      e.preventDefault();
      void rows[active]?.run();
    }
  };

  return (
    <>
      <h2 className="bar">
        Find or do anything
        <button type="button" className="btn small" aria-label="Close" onClick={close}>
          X
        </button>
      </h2>
      <div className="body">
        <input
          className="field"
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
          }}
          onKeyDown={keys}
          placeholder="A task, a person, a file, or something new"
          aria-label="Find or do anything"
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={`${id}-${active}`}
          maxLength={200}
          autoComplete="off"
          spellCheck={false}
        />
        <div ref={list} id={id} role="listbox" aria-label="Results" className="menu in">
          {rows.map((r, i) => (
            <div key={r.group + r.key}>
              {r.group !== rows[i - 1]?.group && (
                <div className="group" aria-hidden="true">
                  {r.group}
                </div>
              )}
              <div id={`${id}-${i}`} data-at={i} role="option" aria-selected={i === active} onPointerMove={() => i !== active && setAt(i)} onClick={() => void r.run()}>
                <Glyph name={r.icon} tint={r.tint} size={22} />
                <span className={r.done ? "struck" : undefined}>
                  {r.label}
                  {r.detail && <small>{r.detail}</small>}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
