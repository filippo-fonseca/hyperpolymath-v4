import "server-only";
import { AppError, escapeLike, must, type Ctx, type NewId, type Row, type Update } from "./ctx";
import { allPages, mentionsOf } from "./links";
import { logAction } from "./log";

// The people directory. Writing @Name anywhere adds someone new and links the
// item to them (see links.ts).

export type Person = Row<"people">;
export type PersonInput = { name?: string; email?: string | null; notes?: string | null; archived?: boolean };

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

export async function listPeople(ctx: Ctx, opts: { query?: string } = {}): Promise<Person[]> {
  return allPages((a, b) => {
    let q = ctx.db.from("people").select().eq("user_id", ctx.userId).is("deleted_at", null);
    if (opts.query) q = q.ilike("name", `%${escapeLike(opts.query)}%`);
    return q.order("name").order("id").range(a, b);
  }, "list people");
}

/** Someone by the name they have now, or else one they had before. */
async function byName(ctx: Ctx, name: string): Promise<Person | null> {
  const people = () => ctx.db.from("people").select().eq("user_id", ctx.userId).is("deleted_at", null).order("created_at").limit(1);
  const { data: now } = await people().ilike("name", escapeLike(name)).maybeSingle();
  if (now) return now;
  return (await people().contains("aliases", [name]).maybeSingle()).data;
}

export async function findPerson(ctx: Ctx, idOrName: string): Promise<Person> {
  const { data } = isUuid(idOrName)
    ? await ctx.db.from("people").select().eq("user_id", ctx.userId).is("deleted_at", null).eq("id", idOrName).maybeSingle()
    : { data: await byName(ctx, idOrName.trim().replace(/^@/, "")) };
  if (!data) throw new AppError(`Nobody called "${idOrName}". Use list_people.`, "not_found");
  return data;
}

function clean(input: PersonInput, ctx: Ctx): Update<"people"> {
  const v: Update<"people"> = {};
  if (input.name !== undefined) {
    v.name = input.name.trim().replace(/^@/, "").replace(/\s+/g, " ");
    if (!v.name) throw new AppError("A person needs a name.");
  }
  if (input.email !== undefined) v.email = input.email?.trim() || null;
  if (input.notes !== undefined) v.notes = input.notes?.trim() || null;
  if (input.archived !== undefined) v.archived_at = input.archived ? ctx.now.toISOString() : null;
  return v;
}

/** Add someone. The same name again gives back the person already there. */
export async function createPerson(ctx: Ctx, input: PersonInput & { name: string }, opts: NewId = {}): Promise<Person> {
  const values = clean(input, ctx);
  const same = await byName(ctx, values.name!);
  if (same) return same;
  const person = must(
    await ctx.db.from("people").insert({ ...values, id: opts.id, name: values.name!, user_id: ctx.userId, created_by: ctx.actor.name }).select().single(),
    "add person",
  );
  await logAction(ctx, { tool: "create_person", entityType: "person", entityId: person.id, before: null, after: person, summary: `Added ${person.name} to people` });
  return person;
}

export async function updatePerson(ctx: Ctx, idOrName: string, input: PersonInput): Promise<Person> {
  const before = await findPerson(ctx, idOrName);
  const values = clean(input, ctx);
  if (values.name && values.name !== before.name) values.aliases = [...new Set([...before.aliases, before.name])].filter((n) => n !== values.name);
  const after = must(await ctx.db.from("people").update(values).eq("id", before.id).eq("user_id", ctx.userId).select().single(), "update person");
  const verb = input.archived === true ? "Archived" : input.archived === false ? "Restored" : "Updated";
  await logAction(ctx, { tool: "update_person", entityType: "person", entityId: before.id, before, after, summary: `${verb} ${after.name}` });
  return after;
}

/** Remove someone from the directory. What mentioned them keeps its text. */
export async function deletePerson(ctx: Ctx, idOrName: string) {
  const before = await findPerson(ctx, idOrName);
  const after = must(await ctx.db.from("people").update({ deleted_at: ctx.now.toISOString() }).eq("id", before.id).eq("user_id", ctx.userId).select().single(), "delete person");
  await logAction(ctx, { tool: "delete_person", entityType: "person", entityId: before.id, before, after, summary: `Deleted ${before.name} from people` });
  return { deleted: before.name };
}

/** A person with everything that mentions them. */
export async function getPerson(ctx: Ctx, idOrName: string) {
  const person = await findPerson(ctx, idOrName);
  return { ...person, mentioned_in: await mentionsOf(ctx, "person", person.id) };
}
