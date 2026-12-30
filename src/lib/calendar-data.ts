import "server-only";
import type { Ctx } from "@/server/ctx";
import { listEvents } from "@/server/google/calendar";
import { canReadFiles, googleConfigured, listAccounts } from "@/server/google/oauth";
import { addDays, localDate, mondayOf } from "@/lib/time";
import type { CalendarData } from "@/lib/dashboard-types";

/**
 * This week and next, for the calendar page, starting on Monday. Never throws: Google errors
 * come back as `error` so they render inline instead of breaking the page.
 */
export async function loadCalendar(ctx: Ctx): Promise<CalendarData> {
  const from = mondayOf(localDate(ctx.now, ctx.tz));
  const to = addDays(from, 13);
  return { ...(await loadGoogle(ctx, from, to)), from, to };
}

async function loadGoogle(ctx: Ctx, from: string, to: string): Promise<Omit<CalendarData, "from" | "to">> {
  const configured = googleConfigured();
  try {
    const accounts = await listAccounts(ctx.db, ctx.userId);
    const safeAccounts = accounts.map((a) => ({
      id: a.id,
      email: a.email,
      calendar_ids: a.calendar_ids,
      default_calendar_id: a.default_calendar_id,
      enabled: a.enabled,
      is_default: a.is_default,
      files: canReadFiles(a),
    }));
    if (!accounts.length) return { configured, accounts: [], events: [], error: null };
    try {
      const events = await listEvents(ctx, { from, to, limit: 200 });
      return { configured, accounts: safeAccounts, events, error: null };
    } catch (e) {
      return { configured, accounts: safeAccounts, events: [], error: message(e) };
    }
  } catch (e) {
    return { configured, accounts: [], events: [], error: message(e) };
  }
}

function message(e: unknown) {
  return e instanceof Error ? e.message : "Couldn't load your calendar.";
}
