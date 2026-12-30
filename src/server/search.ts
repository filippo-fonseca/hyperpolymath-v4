import "server-only";
import { must, type Ctx } from "./ctx";

export type SearchType = "area" | "project" | "person" | "task" | "capture" | "capture_comment" | "ref" | "day_note" | "habit";
export type SearchHit = {
  type: SearchType;
  id: string;
  title: string;
  body: string | null;
  /** The project or area it sits in. */
  parent_id: string | null;
  done: boolean;
  date: string | null;
};

/** "dent app" becomes "dent:* & app:*", so every word matches from its start. */
export function toQuery(raw: string): string {
  return (raw.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .slice(0, 12)
    .map((w) => `${w}:*`)
    .join(" & ");
}

/** Everything the owner has, best match first. Uses the indexes in Postgres and forgives small typos in names. */
export async function searchEverything(ctx: Ctx, raw: string, limit = 40): Promise<SearchHit[]> {
  const q = toQuery(raw);
  if (!q) return [];
  const rows = must(await ctx.db.rpc("search_everything", { p_user: ctx.userId, q, raw: raw.trim().slice(0, 200), max_rows: limit }), "search");
  return rows.map((r) => ({ type: r.type as SearchType, id: r.id, title: r.title, body: r.body || null, parent_id: r.parent_id || null, done: r.done, date: r.date || null }));
}
