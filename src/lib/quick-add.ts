// Quick add: pull a due date, a repeat, a time, a priority and a project out of
// a typed task title ("Call the bank every monday 5pm p1 #Admin"). Pure, so the
// composer can re-run it on every keystroke and tests can pin it down.

import { addDays, isLocalDate, mondayOf, weekdayOf } from "./time";
import { PRIORITY_LABELS, WEEKDAYS_LONG, WEEKDAYS_SHORT, dayLabel, describeRepeat, timeLabel } from "./format";
import type { Recurrence } from "./recurrence";

export type TokenKind = "repeat" | "date" | "time" | "priority" | "project";

export type ParsedToken = { kind: TokenKind; start: number; end: number; text: string };

export type QuickAdd = {
  /** The title with the parsed tokens taken out. */
  title: string;
  due_date?: string;
  /** "HH:MM", 24h. */
  due_time?: string;
  /** Stored scale: 3 is the highest (P1), 0 is none (P4). */
  priority?: number;
  /** A repeat always comes with its first due_date. */
  recurrence?: Recurrence;
  project_id?: string;
  /** What was recognised, in text order, for highlighting. */
  tokens: ParsedToken[];
};

type Candidate = ParsedToken & { value: string | number | Recurrence; first?: string };

// A token is a whole word: start of text or a space before it, and the end of
// text, a space or light punctuation after it.
const BEFORE = String.raw`(?<=^|\s)`;
const AFTER = String.raw`(?=$|[\s,.!?;:)])`;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_NUM = "(?:[12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?";
const MONTH_DAY = `(?:${MONTH}\\s+${DAY_NUM}|${DAY_NUM}\\s+${MONTH})`;
const LONG_DAY = `(?:${WEEKDAYS_LONG.join("|")})`;
// "sun", "sat" and "wed" are also words, so short names need a word before them.
const ANY_DAY = `(?:${WEEKDAYS_LONG.join("|")}|tues|thurs|${WEEKDAYS_SHORT.join("|")})`;
const DATE = [
  "today|tomorrow|next week|this weekend",
  LONG_DAY,
  `(?:this|next)\\s+${ANY_DAY}`,
  "in\\s+(?:an?|\\d{1,3})\\s+(?:day|week|month)s?",
  `${MONTH_DAY}(?:,?\\s+20\\d\\d)?`,
].join("|");
const DATE_RE = new RegExp(`${BEFORE}(?:(?:on|by|due)\\s+(${DATE}|${ANY_DAY})|(${DATE}))${AFTER}`, "gi");
const DAY_LIST = `${ANY_DAY}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)${ANY_DAY})*`;
const REPEAT_RE = new RegExp(
  `${BEFORE}every\\s+(?:(weekday|workday)|(${MONTH_DAY})|(other\\s+|\\d{1,3}\\s+)?(?:(day|week|month|year)s?|(${DAY_LIST}))|(\\d{1,2})(?:st|nd|rd|th))${AFTER}`,
  "gi",
);
const TIME_12_RE = new RegExp(`${BEFORE}(?:at\\s+)?(\\d{1,2})(?::([0-5]\\d))?\\s?(am|pm)${AFTER}`, "gi");
// "5:30 pm" belongs to the 12h pattern, so the 24h one steps aside.
const TIME_24_RE = new RegExp(`${BEFORE}(?:at\\s+)?([01]?\\d|2[0-3]):([0-5]\\d)${AFTER}(?!\\s?[ap]m\\b)`, "gi");
const PRIORITY_RE = new RegExp(`${BEFORE}p([1-4])${AFTER}`, "gi");

const pad = (n: number) => String(n).padStart(2, "0");
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

const dayIndex = (word: string) => WEEKDAYS_SHORT.findIndex((d) => word.toLowerCase().startsWith(d.toLowerCase()));

/** "Jan 20" or "20th january": the next one, unless it says a year. */
function monthDay(words: string, today: string): string | null {
  const month = MONTHS.findIndex((m) => new RegExp(`\\b${m}`, "i").test(words)) + 1;
  const day = Number(/\b(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(words)?.[1]);
  const said = /\b20\d\d\b/.exec(words)?.[0];
  const on = (year: number) => `${year}-${pad(month)}-${pad(day)}`;
  // Feb 29 can be a few years off; Feb 30 never comes.
  for (let y = Number(said ?? today.slice(0, 4)), i = 0; i < (said ? 1 : 9); y++, i++) {
    if (isRealDate(on(y)) && (said || on(y) >= today)) return on(y);
  }
  return null;
}
const isRealDate = (d: string) => isLocalDate(d) && addDays(d, 0) === d;

function monthsOn(today: string, months: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0));
  return `${last.toISOString().slice(0, 8)}${pad(Math.min(d, last.getUTCDate()))}`;
}

/** The date some words mean. "friday" is the next one after today, "next friday" the one in next week. */
function dateFor(words: string, today: string): string | null {
  const w = words.toLowerCase().replace(/\s+/g, " ");
  if (w === "today") return today;
  if (w === "tomorrow") return addDays(today, 1);
  if (w === "next week") return addDays(mondayOf(today), 7);
  if (w === "this weekend") return weekdayOf(today) === 0 ? today : addDays(mondayOf(today), 5);
  const ahead = /^in (an?|\d+) (day|week|month)/.exec(w);
  if (ahead) {
    const n = Number(ahead[1]) || (ahead[1].startsWith("a") ? 1 : 0);
    return ahead[2] === "month" ? monthsOn(today, n) : addDays(today, n * (ahead[2] === "week" ? 7 : 1));
  }
  if (/\d/.test(w)) return monthDay(w, today);
  const next = w.startsWith("next ");
  const target = dayIndex(w.replace(/^(?:this|next) /, ""));
  if (next) return addDays(mondayOf(today), 7 + ((target + 6) % 7));
  return addDays(today, (target - weekdayOf(today) + 7) % 7 || 7);
}

/** A repeat and the first day it falls on, today included. */
function repeatFor(m: RegExpMatchArray, today: string): { rule: Recurrence; first: string } | null {
  const [, workday, date, every, unit, days, nth] = m;
  const from = (test: (d: string) => boolean, d = today) => {
    for (let i = 0; i < 62; i++, d = addDays(d, 1)) if (test(d)) return d;
    return today;
  };
  const onDays = (list: number[], interval: number) => ({
    rule: { freq: "weekly" as const, interval, days: list },
    first: from((d) => list.includes(weekdayOf(d))),
  });
  if (workday) return onDays([1, 2, 3, 4, 5], 1);
  if (date) {
    const first = monthDay(date, today);
    return first === null ? null : { rule: { freq: "monthly", interval: 12, month_day: Number(first.slice(8)) }, first };
  }
  if (nth) {
    const n = Number(nth);
    return n < 1 || n > 31 ? null : { rule: { freq: "monthly", interval: 1, month_day: n }, first: from((d) => Number(d.slice(8)) === n) };
  }
  const interval = every ? Number(every) || 2 : 1;
  if (interval < 1 || (unit?.toLowerCase() === "year" ? interval > 30 : interval > 365)) return null;
  if (days) return onDays([...new Set(days.split(/[\s,&]+|\band\b/i).filter(Boolean).map(dayIndex))].sort(), interval);
  switch (unit.toLowerCase()) {
    case "day":
      return { rule: { freq: "daily", interval }, first: today };
    case "week":
      return { rule: { freq: "weekly", interval }, first: today };
    default:
      return { rule: { freq: "monthly", interval: unit.toLowerCase() === "year" ? interval * 12 : interval }, first: today };
  }
}

function projectAt(text: string, i: number, projects: { id: string; name: string }[]): Candidate | null {
  const rest = text.slice(i + 1);
  const lower = rest.toLowerCase();
  // Longest name first, so "#Side project" beats "#Side".
  const byLength = [...projects].sort((a, b) => b.name.length - a.name.length);
  for (const p of byLength) {
    const name = p.name.trim();
    if (!name || !lower.startsWith(name.toLowerCase())) continue;
    const next = rest[name.length];
    if (next === undefined || /[\s,.!?;:)]/.test(next)) {
      return { kind: "project", start: i, end: i + 1 + name.length, text: text.slice(i, i + 1 + name.length), value: p.id };
    }
  }
  // "#SideProject" or "#side-project" for a name with spaces.
  const word = /^\S+/.exec(rest)?.[0].replace(/[,.!?;:)]+$/, "");
  if (!word) return null;
  const hit = projects.find((p) => squash(p.name) && squash(p.name) === squash(word));
  return hit ? { kind: "project", start: i, end: i + 1 + word.length, text: `#${word}`, value: hit.id } : null;
}

export function parseQuickAdd(input: string, opts: { today: string; projects?: { id: string; name: string }[]; ignore?: readonly TokenKind[] }): QuickAdd {
  const found: Candidate[] = [];
  for (const m of input.matchAll(REPEAT_RE)) {
    const r = repeatFor(m, opts.today);
    if (r) found.push({ kind: "repeat", start: m.index, end: m.index + m[0].length, text: m[0], value: r.rule, first: r.first });
  }
  for (const m of input.matchAll(DATE_RE)) {
    const d = dateFor(m[1] ?? m[2], opts.today);
    if (d) found.push({ kind: "date", start: m.index, end: m.index + m[0].length, text: m[0], value: d });
  }
  for (const m of input.matchAll(TIME_12_RE)) {
    const h = Number(m[1]);
    if (h < 1 || h > 12) continue;
    const h24 = (h % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0);
    found.push({ kind: "time", start: m.index, end: m.index + m[0].length, text: m[0], value: `${pad(h24)}:${m[2] ?? "00"}` });
  }
  for (const m of input.matchAll(TIME_24_RE)) {
    found.push({ kind: "time", start: m.index, end: m.index + m[0].length, text: m[0], value: `${pad(Number(m[1]))}:${m[2]}` });
  }
  for (const m of input.matchAll(PRIORITY_RE)) {
    found.push({ kind: "priority", start: m.index, end: m.index + m[0].length, text: m[0], value: 4 - Number(m[1]) });
  }
  if (opts.projects?.length) {
    for (let i = input.indexOf("#"); i >= 0; i = input.indexOf("#", i + 1)) {
      if (i > 0 && !/\s/.test(input[i - 1])) continue;
      const c = projectAt(input, i, opts.projects);
      if (c) found.push(c);
    }
  }

  // The last mention of each kind wins, as when you correct yourself mid-type.
  const last = new Map<TokenKind, Candidate>();
  // "every monday" holds a date of its own, so the longer one goes first.
  for (const c of found.filter((c) => !opts.ignore?.includes(c.kind)).sort((a, b) => a.start - b.start || b.end - a.end)) {
    const prev = last.get(c.kind);
    const overlaps = [...last.values()].some((o) => o !== prev && c.start < o.end && o.start < c.end);
    if (!overlaps) last.set(c.kind, c);
  }
  const kept = [...last.values()].sort((a, b) => a.start - b.start);

  let title = "";
  let at = 0;
  for (const t of kept) {
    title += input.slice(at, t.start);
    at = t.end;
  }
  title = (title + input.slice(at)).replace(/\s+/g, " ").trim();

  const out: QuickAdd = { title, tokens: kept.map(({ kind, start, end, text }) => ({ kind, start, end, text })) };
  for (const t of kept) {
    if (t.kind === "repeat") {
      out.recurrence = t.value as Recurrence;
      out.due_date ??= t.first;
    }
    if (t.kind === "date") out.due_date = t.value as string;
    if (t.kind === "time") out.due_time = t.value as string;
    if (t.kind === "priority") out.priority = t.value as number;
    if (t.kind === "project") out.project_id = t.value as string;
  }
  return out;
}

/** What was understood, in a few words each, for showing under the text box. */
export function explain(q: QuickAdd, today: string, projects: { id: string; name: string }[] = []): { kind: TokenKind; label: string }[] {
  const out: { kind: TokenKind; label: string }[] = [];
  for (const t of q.tokens) {
    if (t.kind === "repeat") out.push({ kind: t.kind, label: `${describeRepeat(q.recurrence!)}, from ${dayLabel(q.due_date!, today)}` });
    if (t.kind === "date" && !q.recurrence) out.push({ kind: t.kind, label: dayLabel(q.due_date!, today) });
    if (t.kind === "time") out.push({ kind: t.kind, label: timeLabel(q.due_time!)! });
    if (t.kind === "priority") out.push({ kind: t.kind, label: q.priority ? `${PRIORITY_LABELS[q.priority]} priority` : "No priority" });
    if (t.kind === "project") out.push({ kind: t.kind, label: projects.find((p) => p.id === q.project_id)?.name ?? t.text });
  }
  return out;
}

/** The task some typed words make. A time without a date means today. */
export function quickTask(q: QuickAdd, text: string, today: string, opts: { place?: { project?: string | null; area?: string | null }; due?: string } = {}) {
  return {
    title: q.title || text,
    ...(q.project_id ? { project: q.project_id } : opts.place),
    due_date: q.due_date ?? (q.due_time ? today : opts.due),
    due_time: q.due_time,
    priority: q.priority,
    recurrence: q.recurrence,
  };
}

export const MAX_LINES = 50;

/** The lines of a pasted list, without its bullets, numbers and boxes. */
export function pastedLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*\u2022]\s+|\d{1,3}[.)]\s+)?(?:\[[ xX]?\]\s*)?/, "").trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, MAX_LINES);
}

/** "7:15pm", "7pm", "19:15" or just "7". */
export function readTime(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  const hour = /^(\d{1,2})$/.exec(t);
  if (hour) return Number(hour[1]) < 24 ? `${hour[1].padStart(2, "0")}:00` : null;
  const found = parseQuickAdd(t, { today: "2027-01-01" }).due_time;
  return found ?? null;
}
