"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPersonAction, saveRefAction, searchGoogleAction } from "@/app/actions/people";
import { isDraft } from "@/lib/changes";
import type { DashboardData } from "@/lib/dashboard-types";
import { best } from "@/lib/find";
import { mentionAt, newPersonName, pastName, splitMentions, type Asking, type Target, type TargetType } from "@/lib/mentions";
import { play } from "@/lib/sounds";
import { Glyph } from "../ui/glyph";
import { useApp } from "./context";
import { To, type View } from "./nav";
import { tinted } from "./pill";

// "@" in any text. Typing it opens one menu with everyone and everything in
// it, and reading it back turns the name into a link.

export const KIND = {
  person: { icon: "face", tint: "#7fd9c4", word: "Person" },
  area: { icon: "home", tint: "#fff", word: "Area" },
  project: { icon: "folder", tint: "#ffe45c", word: "Project" },
  task: { icon: "today", tint: "#fff", word: "Task" },
  ref: { icon: "page", tint: "#fff", word: "Link" },
  doc: { icon: "page", tint: "#cfe3ff", word: "Drive" },
  email: { icon: "mail", tint: "#fff", word: "Email" },
  thought: { icon: "pencil", tint: "#ffd27a", word: "Thought" },
  day: { icon: "calendar", tint: "#fff", word: "Day" },
} as const;
export type Kind = keyof typeof KIND;

export const targetView = (t: { type: TargetType; id: string }): View => ({ k: t.type, id: t.id });

/** Everything an @ can point at now. Old names of people count too. */
export function targetsOf(data: DashboardData): Target[] {
  const projects = [...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted];
  return [
    ...data.people.map((p): Target => ({ type: "person", id: p.id, label: p.name })),
    ...data.people.flatMap((p) => p.aliases.map((label): Target => ({ type: "person", id: p.id, label }))),
    ...data.areas.areas.map((a): Target => ({ type: "area", id: a.id, label: a.name })),
    ...projects.map((p): Target => ({ type: "project", id: p.id, label: p.name })),
    ...data.refs.map((r): Target => ({ type: "ref", id: r.id, label: r.title })),
    ...data.openTasks.filter((t) => !isDraft(t)).map((t): Target => ({ type: "task", id: t.id, label: t.title })),
  ];
}

/** Text with its mentions as links. `source` is the item it belongs to, so a name that changed since still leads there. */
export function useParts(text: string, source?: string) {
  const { data, targets } = useApp();
  return useMemo(() => {
    if (!text.includes("@")) return [{ text }];
    const own = source ? data.links.filter((l) => l.source_id === source).map((l): Target => ({ type: l.target_type as TargetType, id: l.target_id, label: l.label })) : [];
    const live = new Set(targets.map((t) => t.id));
    return splitMentions(text, [...own.filter((t) => t.type === "task" || live.has(t.id)), ...targets]);
  }, [text, source, data.links, targets]);
}

/** One mention. A file, email or web page opens itself; the rest open their page here. */
export function MentionLink({ text, target }: { text: string; target: Target }) {
  const { data } = useApp();
  const ref = target.type === "ref" ? data.refs.find((r) => r.id === target.id) : undefined;
  const style = tinted(KIND[ref?.kind === "doc" || ref?.kind === "email" ? ref.kind : target.type].tint);
  if (ref) {
    return (
      <a className="pill at-pill" style={style} href={ref.url} target="_blank" rel="noopener noreferrer" title={ref.detail ?? undefined}>
        {text}
      </a>
    );
  }
  return (
    <To view={targetView(target)} className="pill at-pill" style={style}>
      {text}
    </To>
  );
}

export function Linked({ text, source }: { text: string; source?: string }) {
  return useParts(text, source).map((p, i) => (p.target ? <MentionLink key={i} text={p.text} target={p.target} /> : p.text));
}

/** Text that opens its editor when clicked, with any names in it leading where they point. */
export function Openable({ text, source, open, onToggle, lead }: { text: string; source: string; open: boolean; onToggle: () => void; lead?: ReactNode }) {
  const parts = useParts(text, source);
  const handle = parts.findIndex((p) => !p.target && p.text.trim());
  return (
    <>
      {handle !== 0 && lead}
      {parts.map((p, i) =>
        p.target ? (
          <MentionLink key={i} text={p.text} target={p.target} />
        ) : parts.length === 1 ? (
          <button key={i} type="button" className="plain" aria-expanded={open} onClick={onToggle}>
            {lead}
            {p.text}
          </button>
        ) : i === handle ? (
          // A real button is always a block of its own, which breaks lines in odd places next to a link.
          <span
            key={i}
            role="button"
            tabIndex={0}
            className="plain"
            aria-expanded={open}
            aria-label={text}
            onClick={onToggle}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              onToggle();
            }}
          >
            {i === 0 && lead}
            {p.text}
          </span>
        ) : (
          <span key={i} className="plain" onClick={onToggle}>
            {p.text}
          </span>
        ),
      )}
      {handle < 0 && " "}
      {handle < 0 && (
        <button type="button" className="link quiet" aria-expanded={open} onClick={onToggle}>
          edit
        </button>
      )}
    </>
  );
}

type Item = { key: string; kind: Kind; label: string; detail?: string; add?: "person" | { url: string; kind: "doc" | "email"; detail: string } };
const MAX = 8;
const GOOGLE_WAIT_MS = 300;

type Shared = { value: string; onValue: (v: string) => void };
type Props = Shared & (({ multiline?: false } & Omit<ComponentProps<"input">, "value" | "onChange">) | ({ multiline: true } & Omit<ComponentProps<"textarea">, "value" | "onChange">));

/** Under the field, or over it when there is more room there, and never off the side. */
function spotBy(el: HTMLElement): CSSProperties {
  const box = el.getBoundingClientRect();
  const below = window.innerHeight - box.bottom;
  const width = Math.min(440, Math.max(box.width, 280), window.innerWidth - 20);
  const left = Math.max(10, Math.min(box.left, window.innerWidth - width - 10));
  return below < 300 && box.top > below ? { left, width, bottom: window.innerHeight - box.top } : { left, width, top: box.bottom };
}

/** A text box where @ opens the menu. Works like a plain one otherwise. */
export function MentionField({ value, onValue, multiline, onKeyDown, onBlur, ...rest }: Props) {
  const { data, targets, act } = useApp();
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [found, setFound] = useState<{ query: string; items: Item[] }>({ query: "", items: [] });
  const [spot, setSpot] = useState<CSSProperties>({});
  // Names put in just now, which the page may not have heard of yet.
  const [fresh, setFresh] = useState<string[]>([]);
  const cursor = useRef<number | null>(null);

  const query = asking?.query ?? "";
  const items = useMemo((): Item[] => {
    if (!asking) return [];
    const live = targets.filter((t) => t.type !== "task" || data.openTasks.length < 2000);
    const hits = query ? best(live, (t) => t.label, query, MAX) : live.filter((t) => t.type === "person" || t.type === "project").slice(0, MAX);
    const seen = new Set<string>();
    const out: Item[] = [];
    for (const t of hits) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      const ref = t.type === "ref" ? data.refs.find((r) => r.id === t.id) : undefined;
      out.push({ key: t.id, kind: ref && ref.kind !== "link" ? (ref.kind as Kind) : t.type, label: t.label, detail: ref?.detail ?? undefined });
    }
    if (found.query === query) out.push(...found.items.filter((f) => !out.some((o) => o.label === f.label && o.kind === f.kind)));
    const name = newPersonName(query);
    if (name && !data.people.some((p) => p.name.toLowerCase() === name.toLowerCase())) out.push({ key: "new", kind: "person", label: name, add: "person" });
    return out;
  }, [asking, query, targets, found, data]);

  const known = useMemo(() => [...fresh, ...(query.includes(" ") ? targets.map((t) => t.label) : [])], [fresh, query, targets]);
  // "@Anna " is finished, unless there is an Anna Rossi to go on to.
  const longer = items.some((i) => i.add !== "person" && i.label.toLowerCase().startsWith(query.toLowerCase()));
  const open = !!asking && items.length > 0 && (longer || !pastName(query, known));
  // Enter picks a real match. A brand new name is only picked on purpose, so
  // Enter still sends "Lunch with @Marco" the way it is written.
  const first = items[0]?.add === "person" ? null : 0;
  const active = open ? (at === null ? first : Math.min(at, items.length - 1)) : null;

  useEffect(() => {
    if (!data.files || !asking || query.length < 2 || pastName(query, known)) return;
    let live = true;
    const t = window.setTimeout(async () => {
      const res = await searchGoogleAction(query).catch(() => null);
      if (!live || !res?.ok) return;
      setFound({ query, items: res.data.files.map((f) => ({ key: f.url, kind: f.kind, label: f.title, detail: f.detail, add: { url: f.url, kind: f.kind, detail: f.detail } })) });
    }, GOOGLE_WAIT_MS);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [data.files, asking, query, known]);

  useLayoutEffect(() => {
    if (cursor.current === null || !field.current) return;
    field.current.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  }, [value]);

  // The menu floats over the page, so a box that scrolls can't cut it off.
  useEffect(() => {
    if (!open) return;
    const follow = () => field.current && setSpot(spotBy(field.current));
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [open]);

  const look = () => {
    const el = field.current;
    if (!el) return;
    const now = mentionAt(el.value, el.selectionStart ?? el.value.length);
    if (now && !asking) setSpot(spotBy(el));
    if (now?.query !== asking?.query || now?.start !== asking?.start) {
      setAsking(now);
      setAt(null);
    }
  };

  const pick = async (item: Item) => {
    if (!asking) return;
    const { start, end } = asking;
    setAsking(null);
    let label = item.label;
    if (item.add === "person" && label.includes(" ")) {
      // The server reads one new word at a time, so a full name is added first.
      const p = await act(() => createPersonAction({ name: label }), { sound: "add" });
      if (!p) return;
      label = p.name;
    } else if (item.add && item.add !== "person") {
      const add = item.add;
      const r = await act(() => saveRefAction({ title: item.label, ...add }), { sound: "add" });
      if (!r) return;
      label = r.title;
    } else {
      play("click");
    }
    const now = field.current?.value ?? value;
    const after = now.slice(end).replace(/^ /, "");
    const next = `${now.slice(0, start)}@${label} ${after}`;
    cursor.current = start + label.length + 2;
    setFresh((f) => [...f, label]);
    onValue(next);
    field.current?.focus();
  };

  const keys = (e: KeyboardEvent<HTMLInputElement & HTMLTextAreaElement>) => {
    if (open && !e.nativeEvent.isComposing) {
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (step) {
        e.preventDefault();
        const next = ((active ?? (step > 0 ? -1 : 0)) + step + items.length) % items.length;
        setAt(next);
        menu.current?.children[next]?.scrollIntoView({ block: "nearest" });
        return;
      }
      if (e.key === "Escape") {
        // Closes the menu, not the form around it.
        e.preventDefault();
        e.stopPropagation();
        return setAsking(null);
      }
      const item = items[active ?? (e.key === "Tab" ? 0 : -1)];
      const written = !!item && at === null && item.label.toLowerCase() === query.toLowerCase();
      if (item && ((e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !written) || (e.key === "Tab" && !e.shiftKey))) {
        e.preventDefault();
        return void pick(item);
      }
    }
    (onKeyDown as ((e: KeyboardEvent) => void) | undefined)?.(e);
  };

  const props = {
    ref: field,
    className: "field",
    autoComplete: "off",
    ...rest,
    value,
    role: "combobox" as const,
    "aria-expanded": open,
    "aria-controls": open ? id : undefined,
    "aria-autocomplete": "list" as const,
    "aria-activedescendant": active === null ? undefined : `${id}-${active}`,
    onChange: (e: { target: { value: string } }) => {
      onValue(e.target.value);
      look();
    },
    onSelect: look,
    onKeyDown: keys,
    onBlur: (e: unknown) => {
      setAsking(null);
      (onBlur as ((e: unknown) => void) | undefined)?.(e);
    },
  };

  return (
    <span className="at">
      {multiline ? <textarea {...(props as ComponentProps<"textarea">)} /> : <input {...(props as ComponentProps<"input">)} />}
      {open && (
        <div ref={menu} id={id} role="listbox" aria-label="Mention" className="menu up" style={spot}>
          {items.map((item, i) => (
            <div
              key={`${item.kind}${item.key}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => {
                // Keep the cursor in the text box.
                e.preventDefault();
                void pick(item);
              }}
            >
              <Glyph name={KIND[item.kind].icon} tint={KIND[item.kind].tint} size={22} />
              <span>
                {item.add === "person" ? (
                  <>
                    Add <b>{item.label}</b> to people
                  </>
                ) : (
                  item.label
                )}
                {item.detail && <small>{item.detail}</small>}
              </span>
              <small>{item.add === "person" ? "New" : KIND[item.kind].word}</small>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}
