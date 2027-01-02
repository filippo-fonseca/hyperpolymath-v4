"use client";

import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { PRIORITY_LABELS, WEEKDAYS_SHORT, dayLabel, describeRepeat, longDate, timeLabel } from "@/lib/format";
import { parseQuickAdd } from "@/lib/quick-add";
import type { Recurrence } from "@/lib/recurrence";
import { addDays, isLocalTime, mondayOf } from "@/lib/time";
import { AreaGlyph, Glyph } from "../ui/glyph";
import { Drop, List, Select, type Choice } from "../ui/menu";
import { useApp } from "./context";

// Pickers for the values things have: a day, a time, a place, a priority, a
// repeat. Each has a Panel to put in any menu, and a button for forms.

const SHAPE = "field select";

// Days ---------------------------------------------------------------------

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const firstOf = (date: string) => `${date.slice(0, 8)}01`;
const monthAway = (first: string, by: 1 | -1) => firstOf(addDays(first, by === 1 ? 31 : -1));

/** A month to click, the days you pick most, and a box that reads "jan 20" or "in 3 days". */
export function DayPanel({ value, onPick, close, none = "No date", min }: { value: string | null; onPick: (date: string | null) => void; close: () => void; none?: string | null; min?: string }) {
  const { data } = useApp();
  const { today } = data;
  const [month, setMonth] = useState(firstOf(value ?? today));
  const [text, setText] = useState("");
  const typed = text.trim() ? parseQuickAdd(text, { today }).due_date : undefined;
  const allowed = (d: string) => !min || d >= min;
  const pick = (d: string | null) => {
    close();
    if (d !== value) onPick(d);
  };
  const start = mondayOf(month);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i)).filter((d, i, all) => i < 35 || all[35].slice(0, 7) === month.slice(0, 7));
  const quick: [string, string][] = [
    ["Today", today],
    ["Tomorrow", addDays(today, 1)],
    ["Next week", addDays(mondayOf(today), 7)],
  ];

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const on = (e.target as HTMLElement).dataset.day;
    if (!step || !on) return;
    e.preventDefault();
    const next = addDays(on, step);
    const grid = e.currentTarget;
    setMonth((m) => (next.slice(0, 7) === m.slice(0, 7) ? m : firstOf(next)));
    requestAnimationFrame(() => grid.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus());
  };

  return (
    <div className="picker">
      <input
        data-first
        className="field"
        value={text}
        placeholder="jan 20, in 3 days, friday"
        aria-label="Type a day"
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (typed && allowed(typed)) pick(typed);
        }}
      />
      {text.trim() ? (
        <button type="button" className="btn" disabled={!typed || !allowed(typed)} onClick={() => typed && pick(typed)}>
          {typed ? dayLabel(typed, today) : "Not a day I know"}
        </button>
      ) : (
        <div className="quick">
          {quick.map(([label, d]) => (
            <button key={label} type="button" className="btn small" onClick={() => pick(d)}>
              {label}
            </button>
          ))}
          {none && value && (
            <button type="button" className="btn small" onClick={() => pick(null)}>
              {none}
            </button>
          )}
        </div>
      )}
      <div className="month">
        <button type="button" className="btn small" aria-label="Month before" onClick={() => setMonth(monthAway(month, -1))}>
          &lt;
        </button>
        <b aria-live="polite">
          {longDate(month).split(" ")[0]} {month.slice(0, 4)}
        </b>
        <button type="button" className="btn small" aria-label="Month after" onClick={() => setMonth(monthAway(month, 1))}>
          &gt;
        </button>
      </div>
      <div className="days in" onKeyDown={keys}>
        {MONDAY_FIRST.map((d) => (
          <small key={d} aria-hidden="true">
            {WEEKDAYS_SHORT[d].slice(0, 2)}
          </small>
        ))}
        {days.map((d) => (
          <button
            key={d}
            type="button"
            data-day={d}
            className={d.slice(0, 7) === month.slice(0, 7) ? undefined : "other"}
            aria-label={`${longDate(d)}, ${d.slice(0, 4)}`}
            aria-pressed={d === value}
            aria-current={d === today ? "date" : undefined}
            disabled={!allowed(d)}
            onClick={() => pick(d)}
          >
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

type Shape = { className?: string; style?: CSSProperties; children?: ReactNode };

export function DayField({ value, onChange, label, empty = "No date", none, min, className = SHAPE, style, children }: { value: string | null; onChange: (date: string | null) => void; label: string; empty?: string; none?: string | null; min?: string } & Shape) {
  const { data } = useApp();
  const shown = value ? dayLabel(value, data.today) : empty;
  return (
    <Drop label={`${label}: ${shown}`} className={className} style={style} panel={(close) => <DayPanel value={value} onPick={onChange} close={close} none={none} min={min} />}>
      {children ?? <span>{shown}</span>}
    </Drop>
  );
}

// Times --------------------------------------------------------------------

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

/** "7:15pm", "7pm", "19:15" or just "7". */
export function readTime(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  const hour = /^(\d{1,2})$/.exec(t);
  if (hour) return Number(hour[1]) < 24 ? `${hour[1].padStart(2, "0")}:00` : null;
  const found = parseQuickAdd(t, { today: "2027-01-01" }).due_time;
  return found && isLocalTime(found) ? found : null;
}

export function TimePanel({ value, onPick, close, none = "No time" }: { value: string | null; onPick: (time: string | null) => void; close: () => void; none?: string | null }) {
  // Opens around a sensible hour rather than midnight.
  const list = [...TIMES.slice(14), ...TIMES.slice(0, 14)];
  const items: Choice[] = list.map((t) => ({ key: t, label: timeLabel(t)!, words: t, on: t === value, run: () => onPick(t) }));
  if (value && !TIMES.includes(value)) items.unshift({ key: value, label: timeLabel(value)!, on: true });
  if (none && value) items.unshift({ key: "none", label: none, run: () => onPick(null) });
  return (
    <List
      items={items}
      close={close}
      find
      placeholder="7:15pm"
      make={(text) => {
        const t = readTime(text);
        return t && !TIMES.includes(t) ? { key: `typed-${t}`, label: timeLabel(t)!, run: () => onPick(t) } : null;
      }}
    />
  );
}

export function TimeField({ value, onChange, label, empty = "No time", none, disabled, className = SHAPE, style }: { value: string | null; onChange: (time: string | null) => void; label: string; empty?: string; none?: string | null; disabled?: boolean } & Shape) {
  const shown = timeLabel(value) ?? empty;
  return (
    <Drop label={`${label}: ${shown}`} className={className} style={style} disabled={disabled} panel={(close) => <TimePanel value={value} onPick={onChange} close={close} none={none} />}>
      <span>{shown}</span>
    </Drop>
  );
}

// Places -------------------------------------------------------------------

/** Where something lives, as one value: "p:<project>", "a:<area>" or "". */
export type PlaceValue = string;

export function placeValue(item: { project_id: string | null; area_id?: string | null }): PlaceValue {
  return item.project_id ? `p:${item.project_id}` : item.area_id ? `a:${item.area_id}` : "";
}

export function placeIds(v: PlaceValue): { project: string | null; area: string | null } {
  return { project: v.startsWith("p:") ? v.slice(2) : null, area: v.startsWith("a:") ? v.slice(2) : null };
}

type PlaceOption = Omit<Choice, "run" | "on" | "panel"> & { value: PlaceValue };

/** Every place a thing can live, each project under its area. */
function usePlaces(value: PlaceValue, none: string): PlaceOption[] {
  const { data } = useApp();
  const out: PlaceOption[] = [{ value: "", label: none }];
  for (const a of data.areas.areas) {
    if (a.archived_at) continue;
    out.push({ value: `a:${a.id}`, label: a.name, group: a.name, icon: <AreaGlyph area={a} size={20} /> });
    for (const p of a.projects) if (!p.archived_at && (p.status !== "done" || value === `p:${p.id}`)) out.push({ value: `p:${p.id}`, label: p.name, group: a.name, icon: <Glyph name="folder" size={20} /> });
  }
  for (const p of data.areas.unsorted) if (!p.archived_at) out.push({ value: `p:${p.id}`, label: p.name, group: "Projects without an area", icon: <Glyph name="folder" size={20} /> });
  if (!out.some((o) => o.value === value)) out.push({ value, label: "Archived" });
  return out;
}

export function PlacePanel({ value, onPick, close, none = "Nowhere yet" }: { value: PlaceValue; onPick: (v: PlaceValue) => void; close: () => void; none?: string }) {
  const places = usePlaces(value, none);
  return <List close={close} find placeholder="Find a project or area" items={places.map(({ value: v, ...o }) => ({ ...o, key: v || "none", on: v === value, run: () => v !== value && onPick(v) }))} />;
}

export function PlaceSelect({ value, onChange, none = "Nowhere yet", label = "Lives in", className, style }: { value: PlaceValue; onChange: (v: PlaceValue) => void; none?: string; label?: string } & Shape) {
  return <Select label={label} value={value} onChange={onChange} options={usePlaces(value, none)} className={className} style={style} />;
}

/** One area, or none. */
export function AreaPanel({ value, onPick, close, none = "No area" }: { value: string | null; onPick: (area: string | null) => void; close: () => void; none?: string }) {
  const { data } = useApp();
  const areas = data.areas.areas.filter((a) => !a.archived_at || a.id === value);
  return (
    <List
      close={close}
      placeholder="Find an area"
      items={[{ key: "none", label: none, on: !value, run: () => value && onPick(null) }, ...areas.map((a) => ({ key: a.id, label: a.name, icon: <AreaGlyph area={a} size={20} />, on: a.id === value, run: () => a.id !== value && onPick(a.id) }))]}
    />
  );
}

export function AreaSelect({ value, onChange, none = "No area", label = "Area", className = SHAPE, style }: { value: string | null; onChange: (area: string | null) => void; none?: string; label?: string } & Shape) {
  const { data } = useApp();
  const area = data.areas.areas.find((a) => a.id === value);
  return (
    <Drop label={`${label}: ${area?.name ?? none}`} className={className} style={style} panel={(close) => <AreaPanel value={value} onPick={onChange} close={close} none={none} />}>
      {area && <AreaGlyph area={area} size={20} />}
      <span>{area?.name ?? none}</span>
    </Drop>
  );
}

// Priority and repeats -----------------------------------------------------

export const priorityChoices = (value: number, onPick: (p: number) => void): Choice[] => [3, 2, 1, 0].map((p) => ({ key: String(p), label: PRIORITY_LABELS[p], on: p === value, run: () => p !== value && onPick(p) }));

const RULES: [string, Recurrence | null][] = [
  ["Never", null],
  ["Every day", { freq: "daily", interval: 1 }],
  ["Every weekday", { freq: "weekly", interval: 1, days: [1, 2, 3, 4, 5] }],
  ["Every week", { freq: "weekly", interval: 1 }],
  ["Every 2 weeks", { freq: "weekly", interval: 2 }],
  ["Every month", { freq: "monthly", interval: 1 }],
  ["Every year", { freq: "monthly", interval: 12 }],
];

/** The usual repeats, or type your own: "every mon and thu", "every 10 days". */
export function RepeatPanel({ value, onPick, close }: { value: Recurrence | null; onPick: (r: Recurrence | null) => void; close: () => void }) {
  const { data } = useApp();
  // A monthly one remembers its day, which is its own business here.
  const words = value ? describeRepeat({ ...value, month_day: undefined }) : "Never";
  const items: Choice[] = RULES.map(([label, rule]) => ({ label, on: label === words, run: () => label !== words && onPick(rule) }));
  if (!items.some((i) => i.on)) items.splice(1, 0, { label: words, on: true });
  return (
    <List
      items={items}
      close={close}
      find
      placeholder="every mon and thu"
      make={(text) => {
        const rule = parseQuickAdd(/^every\b/i.test(text) ? text : `every ${text}`, { today: data.today }).recurrence;
        return rule ? { key: "typed", label: describeRepeat(rule), run: () => onPick(rule) } : null;
      }}
    />
  );
}
