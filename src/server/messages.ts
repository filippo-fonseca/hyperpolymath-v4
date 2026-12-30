import "server-only";
import { AppError, must, type Ctx } from "./ctx";
import { logAction } from "./log";
import { getRelay } from "./relay";

// The chat in the agent window. A message is a line in the activity log (there
// is no separate table), so the window shows words and changes in one stream.
// Agents read waiting messages in get_overview or read_messages and answer
// with reply_to_owner.

const OWNER_TOOL = "message";
const AGENT_TOOL = "reply_to_owner";
const MAX_WAITING = 20;

export type WaitingMessage = { id: string; text: string; at: string };

function clean(text: string) {
  const t = text.trim();
  if (!t) throw new AppError("The message is empty.");
  if (t.length > 2000) throw new AppError("Keep a message under 2000 characters.");
  return t;
}

/** Messages the owner sent since any agent last replied, oldest first. */
export async function waitingMessages(ctx: Ctx): Promise<WaitingMessage[]> {
  const { data: last } = await ctx.db
    .from("actions")
    .select("created_at")
    .eq("user_id", ctx.userId)
    .eq("tool", AGENT_TOOL)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let q = ctx.db.from("actions").select("id, summary, created_at").eq("user_id", ctx.userId).eq("tool", OWNER_TOOL);
  if (last) q = q.gt("created_at", last.created_at);
  const rows = must(await q.order("created_at", { ascending: false }).limit(MAX_WAITING), "waiting messages");
  return rows.reverse().map((r) => ({ id: r.id, text: r.summary, at: r.created_at }));
}

/** An agent's line in the window. It also marks the waiting messages as answered. */
export async function replyToOwner(ctx: Ctx, text: string) {
  const row = await logAction(ctx, { tool: AGENT_TOOL, entityType: "message", entityId: null, before: null, after: null, summary: clean(text) });
  return { sent: true, at: row.created_at };
}

/** Body for the agent's webhook. Pure, so the wording is testable. */
export function messagePayload(text: string, now: Date, tz: string) {
  return {
    source: "hyperpolymath",
    kind: "owner_message",
    at: now.toISOString(),
    timezone: tz,
    instructions:
      "The owner sent you this message from the Hyperpolymath app. Do what it asks with the Hyperpolymath MCP tools, then answer with reply_to_owner so it shows in the app.",
    message: text,
  };
}

/**
 * Leave a message for the agent. It always waits in get_overview; when the
 * account has a webhook, the agent is also woken right away. `delivered` says
 * whether that worked, so the window never claims more than happened.
 */
export async function messageAgent(ctx: Ctx, text: string): Promise<{ delivered: boolean }> {
  const t = clean(text);
  await logAction(ctx, { tool: OWNER_TOOL, entityType: "message", entityId: null, before: null, after: null, summary: t });
  try {
    const relay = await getRelay(ctx.db, ctx.userId);
    if (!relay) return { delivered: false };
    const res = await fetch(relay.url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${relay.token}` },
      body: JSON.stringify(messagePayload(t, ctx.now, ctx.tz)),
      signal: AbortSignal.timeout(8_000),
    });
    return { delivered: res.ok };
  } catch (e) {
    console.error("[message]", e);
    return { delivered: false };
  }
}
