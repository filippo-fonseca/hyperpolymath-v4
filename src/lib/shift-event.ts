import type { CalendarEvent } from "./dashboard-types";
import { addDays, daysBetween, zonedParts, zonedToUtc } from "./time";

/** An event some days later or earlier, at the same local time and just as long. */
export function shiftEvent(e: CalendarEvent, days: number, tz: string): { next: CalendarEvent; patch: { date: string; end_date?: string } } {
  if (e.all_day) {
    const date = addDays(e.start.slice(0, 10), days);
    // It ends on the morning after its last day.
    const end = addDays(e.end.slice(0, 10), days);
    const long = daysBetween(date, end) > 1;
    return { next: { ...e, start: date, end }, patch: { date, ...(long ? { end_date: addDays(end, -1) } : {}) } };
  }
  const local = zonedParts(new Date(e.start), tz);
  const date = addDays(local.date, days);
  const start = zonedToUtc(date, local.time, tz);
  const end = new Date(start.getTime() + Date.parse(e.end) - Date.parse(e.start));
  return { next: { ...e, start: start.toISOString(), end: end.toISOString() }, patch: { date } };
}
