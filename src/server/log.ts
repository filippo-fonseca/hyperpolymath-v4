import "server-only";
import { asJson, AppError, must, type Ctx, type Row } from "./ctx";
import { same } from "@/lib/same";
import { changedKeys, historyOf, nameOf, revertSummary } from "@/lib/undo";

// The audit log. Every write records before/after snapshots so the activity
// view can show what happened and revert it.

export type EntityType =
  | "task"
  | "reminder"
  | "habit"
  | "habit_log"
  | "capture"
  | "capture_comment"
  | "widget"
  | "bot"
  | "routine"
  | "area"
  | "project"
  | "profile"
  | "suggestion"
  | "message"
  | "person"
  | "ref"
  | "day_note"
  | "event";

const TABLE: Record<
  Exclude<EntityType, "event" | "message">,
  "tasks" | "reminders" | "habits" | "habit_logs" | "captures" | "widgets" | "bots" | "routines" | "areas" | "projects" | "profiles" | "capture_comments" | "suggestions" | "people" | "refs" | "day_notes"
> = {
  task: "tasks",
  reminder: "reminders",
  habit: "habits",
  habit_log: "habit_logs",
  capture: "captures",
  capture_comment: "capture_comments",
  widget: "widgets",
  bot: "bots",
  routine: "routines",
  area: "areas",
  project: "projects",
  profile: "profiles",
  suggestion: "suggestions",
  person: "people",
  ref: "refs",
  day_note: "day_notes",
};

// Tables keyed by the account id itself rather than a user_id column.
const OWNER_COLUMN: Partial<Record<EntityType, "id">> = { profile: "id" };
// Only these columns are restored on revert (the rest is synced from auth).
const REVERT_COLUMNS: Partial<Record<EntityType, string[]>> = { profile: ["display_name", "avatar_url"] };

// Tables where "create" is undone by soft delete rather than a hard delete.
const SOFT_DELETE = new Set<EntityType>(["task", "capture", "capture_comment", "widget", "routine", "area", "project", "suggestion", "person", "ref", "day_note"]);
const IMMUTABLE = new Set(["id", "user_id", "created_at", "updated_at"]);

export async function logAction(
  ctx: Ctx,
  a: {
    tool: string;
    entityType: EntityType;
    entityId: string | null;
    before: unknown;
    after: unknown;
    summary: string;
  },
): Promise<Row<"actions">> {
  // Saved text may mention people and things with @. See links.ts.
  if (a.entityId) await (await import("./links")).syncLinks(ctx, a.entityType, a.entityId, a.before, a.after);
  return must(
    await ctx.db
      .from("actions")
      .insert({
        user_id: ctx.userId,
        actor_kind: ctx.actor.kind,
        bot_id: ctx.actor.kind === "bot" ? ctx.actor.botId : null,
        tool: a.tool,
        entity_type: a.entityType,
        entity_id: a.entityId,
        before: asJson(a.before ?? null),
        after: asJson(a.after ?? null),
        summary: a.summary,
      })
      .select()
      .single(),
    "log action",
  );
}

export async function listActions(
  ctx: Ctx,
  opts: { botId?: string; actor?: "user"; limit?: number; before?: string } = {},
) {
  let q = ctx.db
    .from("actions")
    .select("*, bot:bots(id, name, avatar_shape, avatar_color)")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(Math.min(opts.limit ?? 50, 200));
  if (opts.actor) q = q.eq("actor_kind", opts.actor);
  if (opts.botId) q = q.eq("bot_id", opts.botId);
  if (opts.before) q = q.lt("created_at", opts.before);
  return must(await q, "list actions");
}

/**
 * Undo an action by putting back what it changed. Later changes to other
 * fields stay. Refuses if the same fields changed again since (someone else
 * edited them) unless `force` is set.
 */
export async function revertAction(ctx: Ctx, actionId: string, force = false) {
  const action = must(
    await ctx.db.from("actions").select().eq("id", actionId).eq("user_id", ctx.userId).maybeSingle(),
    "action",
  );
  if (action.reverted_at) throw new AppError("That action was already reverted.", "conflict");
  if (!action.entity_id) throw new AppError("That action can't be reverted.");
  const type = action.entity_type as EntityType;
  if (type === "message") throw new AppError("A message can't be undone.");
  if (type !== "event" && !TABLE[type as Exclude<EntityType, "event" | "message">]) {
    throw new AppError(`Unknown entity type ${action.entity_type}`);
  }

  // Claim the action first so two concurrent reverts can't both apply.
  const { data: claimed } = await ctx.db
    .from("actions")
    .update({ reverted_at: ctx.now.toISOString() })
    .eq("id", action.id)
    .is("reverted_at", null)
    .select("id");
  if (!claimed?.length) throw new AppError("That action was already reverted.", "conflict");

  try {
    if (type === "event") {
      // Calendar events live in Google; the calendar module knows how to undo them.
      const { revertEventAction } = await import("./google/calendar");
      const { restored, current, entityId } = await revertEventAction(ctx, action, force);
      return await finishRevert(ctx, action, type, current, restored, entityId);
    }
    const restored = await revertRow(ctx, action, type, force);
    return await finishRevert(ctx, action, type, restored.current, restored.restored);
  } catch (e) {
    await ctx.db.from("actions").update({ reverted_at: null }).eq("id", action.id);
    throw e;
  }
}

/** How far back undo looks. */
const HISTORY = 200;

/**
 * Undo or redo the last thing you did, as Command+Z does. `skip` holds actions
 * that could not be taken back before, so the next press goes past them.
 */
export async function stepHistory(ctx: Ctx, way: "undo" | "redo", skip: string[] = []) {
  const step = historyOf(await listActions(ctx, { actor: "user", limit: HISTORY }), skip)[way].at(-1);
  if (!step) return { did: null, stuck: [], why: null };
  const name = nameOf(step.lines.at(-1)!.summary);
  // The last change first, the way they would be undone one by one.
  for (const line of [...step.lines].reverse()) {
    try {
      await revertAction(ctx, line.id);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      return { did: null, stuck: step.lines.map((l) => l.id), why: e.code === "conflict" ? `"${name}" can't be ${way === "undo" ? "undone" : "redone"}, because it changed again since.` : e.message };
    }
  }
  return { did: name, stuck: [], why: null };
}

async function revertRow(ctx: Ctx, action: Row<"actions">, type: Exclude<EntityType, "event" | "message">, force: boolean) {
  const table = TABLE[type];
  const id = action.entity_id!;
  const before = action.before as Record<string, unknown> | null;
  const after = action.after as Record<string, unknown> | null;
  const owner = OWNER_COLUMN[type] ?? "user_id";
  const { data: current } = await ctx.db.from(table as "tasks").select().eq("id", id).eq(owner, ctx.userId).maybeSingle();
  const cur = current as Record<string, unknown> | null;

  // Adding something changed all of it. Anything else changed only some fields.
  const touched = before ? changedKeys(before, after) : Object.keys(after ?? {}).filter((k) => !IMMUTABLE.has(k));
  // Bots change on every call (last_seen_at), so a bot is never stale.
  if (type !== "bot" && !force && cur && after && touched.some((k) => !same(cur[k], after[k]))) {
    throw new AppError(
      "This item changed after that action. Revert anyway with force, or revert the later action first.",
      "conflict",
    );
  }

  let restored: unknown = null;
  if (!before) {
    // Undo a create.
    if (SOFT_DELETE.has(type)) {
      restored = must(
        await ctx.db
          .from(table as "tasks")
          .update({ deleted_at: ctx.now.toISOString() })
          .eq("id", id)
          .eq("user_id", ctx.userId)
          .select()
          .single(),
        "revert create",
      );
    } else {
      await ctx.db.from(table as "tasks").delete().eq("id", id).eq(owner, ctx.userId);
    }
  } else if (!cur) {
    // Row was hard-deleted: put it back.
    restored = must(await ctx.db.from(table as "tasks").insert(before as never).select().single(), "revert delete");
  } else {
    const only = REVERT_COLUMNS[type];
    const patch = Object.fromEntries(
      Object.entries(before).filter(([k]) => touched.includes(k) && !IMMUTABLE.has(k) && (!only || only.includes(k))),
    );
    // Nothing of it is left to put back.
    if (!Object.keys(patch).length) return { current: cur, restored: cur };
    restored = must(
      await ctx.db
        .from(table as "tasks")
        .update(patch as never)
        .eq("id", id)
        .eq(owner, ctx.userId)
        .select()
        .single(),
      "revert update",
    );
  }

  // Un-deleting a task brings back the reminders that deleting it switched off.
  if (type === "task" && before && !before.deleted_at && cur?.deleted_at) {
    await ctx.db
      .from("reminders")
      .update({ active: true })
      .eq("task_id", id)
      .eq("user_id", ctx.userId)
      .not("next_fire_at", "is", null);
  }
  // Deleting it again, or undoing that it was ever added, switches them off.
  if (type === "task" && cur && !cur.deleted_at && (restored as { deleted_at?: string } | null)?.deleted_at) {
    await ctx.db.from("reminders").update({ active: false }).eq("task_id", id).eq("user_id", ctx.userId);
  }
  // Undoing an accepted suggestion also removes the task or capture it became.
  if (type === "suggestion" && before?.status === "pending" && after?.status === "accepted" && after.result_id) {
    const made = after.kind === "task" ? "tasks" : "captures";
    await ctx.db
      .from(made)
      .update({ deleted_at: ctx.now.toISOString() })
      .eq("id", after.result_id as string)
      .eq("user_id", ctx.userId);
  }
  // Accepting it again brings that back.
  if (type === "suggestion" && before?.status === "accepted" && after?.status === "pending" && before.result_id) {
    await ctx.db
      .from(before.kind === "task" ? "tasks" : "captures")
      .update({ deleted_at: null })
      .eq("id", before.result_id as string)
      .eq("user_id", ctx.userId);
  }
  return { current: cur, restored };
}

async function finishRevert(
  ctx: Ctx,
  action: Row<"actions">,
  type: EntityType,
  current: unknown,
  restored: unknown,
  entityId = action.entity_id,
) {
  const undo = await logAction(ctx, {
    tool: "revert_action",
    entityType: type,
    entityId,
    before: current,
    after: restored,
    summary: revertSummary(action.tool, action.summary),
  });
  await ctx.db.from("actions").update({ reverted_by: undo.id }).eq("id", action.id);
  return { reverted: action.summary, entity_type: type, entity_id: entityId };
}
