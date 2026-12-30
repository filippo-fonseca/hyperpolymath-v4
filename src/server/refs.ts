import "server-only";
import { AppError, escapeLike, must, type Ctx, type Row } from "./ctx";
import { allPages, mentionsOf } from "./links";
import { logAction } from "./log";

// References: things that live somewhere else and were pointed at, like a
// Drive file, an email or a web page. Only the title and address are kept.

export type Ref = Row<"refs">;
export type RefKind = "doc" | "email" | "link";

/** Only web addresses, so a saved link can never run code in the page. */
function safeUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new AppError("That isn't a full web address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new AppError("Only http and https addresses can be saved.");
  return url.toString();
}

const KIND_WORD: Record<RefKind, string> = { doc: "file", email: "email", link: "link" };

export async function listRefs(ctx: Ctx, opts: { query?: string } = {}): Promise<Ref[]> {
  return allPages((a, b) => {
    let q = ctx.db.from("refs").select().eq("user_id", ctx.userId).is("deleted_at", null);
    if (opts.query) q = q.ilike("title", `%${escapeLike(opts.query)}%`);
    return q.order("created_at", { ascending: false }).order("id").range(a, b);
  }, "list references");
}

export async function getRef(ctx: Ctx, id: string) {
  const ref = must(await ctx.db.from("refs").select().eq("id", id).eq("user_id", ctx.userId).is("deleted_at", null).maybeSingle(), "reference");
  return { ...ref, mentioned_in: await mentionsOf(ctx, "ref", ref.id) };
}

/** Save a reference so @title can point at it. The same address again updates it. */
export async function saveRef(ctx: Ctx, input: { title: string; url: string; kind?: RefKind; detail?: string | null }): Promise<Ref> {
  const title = input.title.trim().replace(/\s+/g, " ").replace(/^@+/, "").slice(0, 300);
  if (!title) throw new AppError("A reference needs a title.");
  const url = safeUrl(input.url);
  const values = { title, kind: input.kind ?? "link", detail: input.detail?.trim().slice(0, 1000) || null };
  const { data: before } = await ctx.db.from("refs").select().eq("user_id", ctx.userId).eq("url", url).is("deleted_at", null).maybeSingle();
  if (before && before.title === title && (input.detail === undefined || before.detail === values.detail)) return before;
  const after = before
    ? must(await ctx.db.from("refs").update(values).eq("id", before.id).eq("user_id", ctx.userId).select().single(), "update reference")
    : must(await ctx.db.from("refs").insert({ ...values, url, user_id: ctx.userId }).select().single(), "save reference");
  await logAction(ctx, {
    tool: "save_reference",
    entityType: "ref",
    entityId: after.id,
    before,
    after,
    summary: `${before ? "Updated" : "Saved"} the ${KIND_WORD[after.kind as RefKind]} "${after.title}"`,
  });
  return after;
}

export async function deleteRef(ctx: Ctx, id: string) {
  const before = must(await ctx.db.from("refs").select().eq("id", id).eq("user_id", ctx.userId).is("deleted_at", null).maybeSingle(), "reference");
  const after = must(await ctx.db.from("refs").update({ deleted_at: ctx.now.toISOString() }).eq("id", id).eq("user_id", ctx.userId).select().single(), "delete reference");
  await logAction(ctx, { tool: "delete_reference", entityType: "ref", entityId: id, before, after, summary: `Forgot "${before.title}"` });
  return { deleted: before.title };
}
