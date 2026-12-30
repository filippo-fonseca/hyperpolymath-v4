import "server-only";
import { AppError, must, type Ctx, type Row } from "./ctx";
import type { EntityType } from "./log";
import { findMentions, nameFromHandle, type Target, type TargetType } from "@/lib/mentions";

// Who mentions what. Every write already passes through logAction, so that is
// where the @names in the saved text turn into rows here. Reading them the
// other way round gives each person, project or file its list of references.

export type Link = Row<"links">;
export type SourceType = "task" | "capture" | "capture_comment" | "project" | "person" | "day_note" | "event";

type Fields = Record<string, unknown> | null;
type EventSnapshot = { event?: { summary?: string; description?: string; start?: { date?: string; dateTime?: string } } };

const TEXTS: Record<SourceType, (row: Record<string, unknown>) => unknown[]> = {
  task: (r) => [r.title, r.notes],
  capture: (r) => [r.content],
  capture_comment: (r) => [r.content],
  project: (r) => [r.name, r.description],
  person: (r) => [r.notes],
  day_note: (r) => [r.content],
  event: (r) => [(r as EventSnapshot).event?.summary, (r as EventSnapshot).event?.description],
};

const isSource = (type: string): type is SourceType => type in TEXTS;
const textOf = (type: SourceType, row: Fields) => (row ? TEXTS[type](row).filter((t): t is string => typeof t === "string").join("\n") : "");

/** PostgREST returns 1,000 rows at most, so longer lists are read in pages. */
export async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, what: string, max = 10_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const rows = must(await page(from, from + 999), what);
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Everything of the owner's that an @ can point at. */
export async function linkTargets(ctx: Ctx): Promise<Target[]> {
  const named = (table: "areas" | "projects") =>
    allPages((a, b) => ctx.db.from(table).select("id, name").eq("user_id", ctx.userId).is("deleted_at", null).order("created_at").order("id").range(a, b), table);
  const [people, areas, projects, refs, tasks] = await Promise.all([
    allPages((a, b) => ctx.db.from("people").select("id, name, aliases").eq("user_id", ctx.userId).is("deleted_at", null).order("created_at").order("id").range(a, b), "people"),
    named("areas"),
    named("projects"),
    allPages((a, b) => ctx.db.from("refs").select("id, title").eq("user_id", ctx.userId).is("deleted_at", null).order("created_at", { ascending: false }).order("id").range(a, b), "references"),
    allPages((a, b) => ctx.db.from("tasks").select("id, title").eq("user_id", ctx.userId).is("deleted_at", null).neq("status", "done").order("created_at", { ascending: false }).order("id").range(a, b), "tasks"),
  ]);
  const as = (type: TargetType, rows: { id: string; name?: string; title?: string }[]): Target[] => rows.map((r) => ({ type, id: r.id, label: r.name ?? r.title ?? "" }));
  return [...as("person", people), ...people.flatMap((p) => p.aliases.map((label): Target => ({ type: "person", id: p.id, label }))), ...as("area", areas), ...as("project", projects), ...as("ref", refs), ...as("task", tasks)];
}

/**
 * Save what a just-written item mentions. A capitalized @Name nobody has met
 * yet becomes a new person. Never fails the write it follows.
 */
export async function syncLinks(ctx: Ctx, type: EntityType, id: string, before: unknown, after: unknown): Promise<void> {
  if (!isSource(type)) return;
  const was = textOf(type, before as Fields);
  const now = textOf(type, after as Fields);
  if (was === now && before) return;
  if (!was.includes("@") && !now.includes("@")) return;
  try {
    // A deleted row keeps its links, hidden, so an undo brings them back. An
    // event that is gone for good has nothing to come back to.
    if ((after as { deleted_at?: string } | null)?.deleted_at) return;
    const mine = () => ctx.db.from("links").delete().eq("user_id", ctx.userId).eq("source_type", type).eq("source_id", id);
    if (!now.includes("@")) return void (await mine());

    const [{ data: old }, targets] = await Promise.all([
      ctx.db.from("links").select("target_type, target_id, label").eq("user_id", ctx.userId).eq("source_type", type).eq("source_id", id),
      linkTargets(ctx),
    ]);
    // What this item already pointed at wins, also under the name used then.
    const kept: Target[] = (old ?? []).map((l) => ({ type: l.target_type as TargetType, id: l.target_id, label: l.label }));
    const found = findMentions(now, [...kept, ...targets]);

    const rows = new Map<string, { target_type: string; target_id: string; label: string }>();
    const met = new Map<string, string>();
    for (const m of found) {
      let target = m.target;
      if (!target) {
        const name = nameFromHandle(m.label);
        const known = met.get(name.toLowerCase());
        const { createPerson } = await import("./people");
        const personId = known ?? (await createPerson(ctx, { name })).id;
        met.set(name.toLowerCase(), personId);
        target = { type: "person", id: personId, label: name };
      }
      if (target.id === id) continue;
      rows.set(`${target.type}:${target.id}`, { target_type: target.type, target_id: target.id, label: m.label });
    }
    await mine();
    if (!rows.size) return;
    const event = type === "event" ? (after as EventSnapshot).event : null;
    const { error } = await ctx.db.from("links").insert(
      [...rows.values()].map((r) => ({
        ...r,
        user_id: ctx.userId,
        source_type: type,
        source_id: id,
        source_title: event ? (event.summary ?? "(no title)") : null,
        source_date: event ? (event.start?.date ?? event.start?.dateTime?.slice(0, 10) ?? null) : ((after as { date?: string }).date ?? null),
      })),
    );
    if (error) throw new AppError(error.message);
  } catch (e) {
    console.error("[links]", e instanceof Error ? e.message : e);
  }
}

export async function listLinks(ctx: Ctx): Promise<Link[]> {
  return allPages((a, b) => ctx.db.from("links").select().eq("user_id", ctx.userId).order("created_at", { ascending: false }).order("id").range(a, b), "links");
}

export type MentionRow = { type: SourceType; id: string; title: string; date: string | null; done?: boolean; /** The thought a reply is on. */ capture_id?: string };

/** What mentions a person, area, project, task or reference, newest first. */
export async function mentionsOf(ctx: Ctx, type: TargetType, id: string, limit = 100): Promise<MentionRow[]> {
  const links = must(
    await ctx.db
      .from("links")
      .select()
      .eq("user_id", ctx.userId)
      .eq("target_type", type)
      .eq("target_id", id)
      .order("created_at", { ascending: false })
      .limit(limit),
    "mentions",
  );
  const ids = (t: SourceType) => links.filter((l) => l.source_type === t).map((l) => l.source_id);
  const rows = new Map<string, MentionRow>();
  const read = async <T extends { id: string }>(t: SourceType, get: (ids: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, shape: (r: T) => Omit<MentionRow, "type" | "id">) => {
    const wanted = ids(t);
    if (!wanted.length) return;
    for (const r of must(await get(wanted), `mentions in ${t}`)) rows.set(`${t}:${r.id}`, { type: t, id: r.id, ...shape(r) });
  };
  const db = ctx.db;
  await Promise.all([
    read("task", (i) => db.from("tasks").select("id, title, due_date, status").eq("user_id", ctx.userId).is("deleted_at", null).in("id", i), (r) => ({ title: r.title, date: r.due_date, done: r.status === "done" || undefined })),
    read("capture", (i) => db.from("captures").select("id, content, created_at").eq("user_id", ctx.userId).is("deleted_at", null).in("id", i), (r) => ({ title: r.content.slice(0, 200), date: r.created_at.slice(0, 10) })),
    read("capture_comment", (i) => db.from("capture_comments").select("id, content, created_at, capture_id").eq("user_id", ctx.userId).is("deleted_at", null).in("id", i), (r) => ({ title: r.content.slice(0, 200), date: r.created_at.slice(0, 10), capture_id: r.capture_id })),
    read("project", (i) => db.from("projects").select("id, name").eq("user_id", ctx.userId).is("deleted_at", null).in("id", i), (r) => ({ title: r.name, date: null })),
    read("person", (i) => db.from("people").select("id, name").eq("user_id", ctx.userId).is("deleted_at", null).in("id", i), (r) => ({ title: r.name, date: null })),
    read("day_note", (i) => db.from("day_notes").select("id, content, date").eq("user_id", ctx.userId).is("deleted_at", null).in("id", i), (r) => ({ title: r.content.slice(0, 200), date: r.date })),
  ]);
  return links.flatMap((l): MentionRow[] => {
    if (l.source_type === "event") return [{ type: "event", id: l.source_id, title: l.source_title ?? "(no title)", date: l.source_date }];
    const row = rows.get(`${l.source_type}:${l.source_id}`);
    return row ? [row] : [];
  });
}
