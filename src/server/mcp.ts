import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { AppError, makeCtx, type Ctx } from "./ctx";
import { archiveBot, renameBot, resolveBotActor, listBots, setCoordinator, updateBot } from "./bots";
import { getOverview } from "./overview";
import { completeTask, copyProject, createTask, deleteTask, listTasks, reopenTask, rescheduleTasks, updateTask } from "./tasks";
import { cancelReminder, listReminders, setReminder, snoozeReminder, updateReminder } from "./reminders";
import { createHabit, deleteHabit, listHabits, logHabit, updateHabit } from "./habits";
import { convertCaptureToTask, createCapture, deleteCapture, listCaptures, markCaptureSeen, updateCapture } from "./captures";
import { addComment, deleteComment, listComments } from "./capture-comments";
import { acceptSuggestion, dismissSuggestion, listSuggestions, suggest } from "./suggestions";
import { replyToOwner, waitingMessages } from "./messages";
import { GUIDE_TOPICS, guideMarkdown } from "./agent-guide";
import { listActions, revertAction } from "./log";
import { setTimezone } from "./settings";
import { createArea, createProject, deleteArea, deleteProject, getArea, getProject, listAreas, updateArea, updateProject } from "./projects";
import { finishRun, listRoutines, registerRoutine, removeRoutine, startRun, updateRoutine } from "./routines";
import { deletePerson, createPerson, getPerson, listPeople, updatePerson } from "./people";
import { deleteRef, listRefs, saveRef } from "./refs";
import { getDay, getWeek, writeDayNote } from "./days";
import { mentionsOf } from "./links";
import { searchEverything } from "./search";
import { findFiles } from "./google/files";
import { createEvent, deleteEvent, listCalendars, listEvents, updateEvent } from "./google/calendar";
import { scheduleSchema } from "@/lib/schedule";
import { recurrenceSchema } from "@/lib/recurrence";
import { AREA_ICONS } from "@/lib/area-icons";
import { isLocalDate, isLocalTime } from "@/lib/time";
import { BATCH_LIMIT, DAILY_LIMIT_PER_SOURCE } from "@/lib/suggestions";

/**
 * Server instructions every client receives on connect. Keep them short and
 * client-neutral: persona and voice belong in the client's own prompt. Detail
 * lives in src/server/agent-guide.ts, which get_guide serves on request.
 */
const BASE_INSTRUCTIONS = `Hyperpolymath holds the owner's life as Areas > Projects > Tasks, plus habits, loose thoughts (captures), reminders and calendar. You can create, read, update and delete all of it. The owner watches your changes in the app and can undo each one.

- Call get_overview first in any conversation about their tasks or day. Use its now and timezone, never your own clock or memory.
- New here or unsure how something works? get_guide explains it by topic (${GUIDE_TOPICS.join(", ")}).
- Pass your own agent name as \`bot\`. Results omit empty fields.
- Filing: pass project when one clearly fits (it brings its area), or area alone when something belongs to that part of life but to no project. Not sure: leave both out. Never create an area or project just to file one item. Confirm where it went using filed_under.
- "X is done": find the task (list_tasks with query) and complete_task. If nothing matches, ask before creating one.
- "Remind me ..." is a task plus set_reminder. It shows in the open app, and reaches you if they set a webhook. Never schedule a separate job for one unless they ask.
- Write @Name in any text to link it to a person; a new capitalized name is added to people. @ also points at areas, projects, tasks and saved files.
- Ideas, links and notes without a clear action are captures, not tasks.
- With no date given, leave due_date empty rather than guess. After setting a date, say it in words ("tomorrow, Thu Dec 31").
- messages_from_owner in get_overview are things they said to you in the app. Do them, then answer once with reply_to_owner.
- When you notice something worth saving that they didn't ask for, call suggest. Direct requests go straight to create_task or create_capture.
- Use these calendar tools, not another connector, so changes are logged. Never invite people unless asked.
- If you run scheduled work: register_routine it, call start_routine_run first (stop if enabled is false) and finish_routine_run last.
- Ask before deleting anything they didn't name. Own mistakes and undo them with revert_action.`;

const bot = z.string().min(1).max(60).optional().describe("Your agent name");
const date = z.string().refine(isLocalDate, "YYYY-MM-DD").describe("Local date YYYY-MM-DD");
const time = z.string().refine(isLocalTime, "HH:MM").describe("Local time HH:MM (24h)");
// Refinements validate without emitting zod's long regexes into tools/list.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = z.string().refine((v) => UUID_RE.test(v), "expected a uuid");
const ISO_DATETIME = z.iso.datetime({ offset: true });
const isoDateTime = z
  .string()
  .refine((v) => ISO_DATETIME.safeParse(v).success, "expected an ISO datetime with offset")
  .describe("ISO datetime");

const areaRef = z.string().max(80).nullable().optional().describe("Area name or id, only when it fits no project; null clears");

const taskFields = {
  notes: z.string().max(10000).nullable().optional().describe("Lines like \"- [ ] Buy paint\" show as steps to tick"),
  status: z.enum(["todo", "doing", "done"]).optional(),
  priority: z.number().int().min(0).max(3).optional().describe("0 none, 1 low, 2 medium, 3 high"),
  project: z.string().max(120).nullable().optional().describe("Project name or id; null clears"),
  area: areaRef,
  due_date: date.nullable().optional(),
  due_time: time.nullable().optional(),
  recurrence: recurrenceSchema.nullable().optional().describe("Repeat rule. Completing rolls the due date forward."),
};

const reminderFields = {
  schedule: scheduleSchema.describe(
    'When to nudge, e.g. {"type":"daily","times":["10:00"],"days":[1,3,5]} or every 3h 9 to 22: {"type":"interval","every_minutes":180,"window":{"start":"09:00","end":"22:00"}}',
  ),
  until: z
    .enum(["done", "date", "count", "once"])
    .optional()
    .describe('done (default with a task): until completed; date: until until_date; count: after count nudges; once'),
  until_date: date.optional(),
  count: z.number().int().min(1).max(500).optional(),
};

const resurfaceField = scheduleSchema.describe(
  'When it comes back (shown in Resurfaced until marked seen). Reminder schedule shape, e.g. {"type":"once","date":"2026-11-14","time":"09:00"}; every 3 days: {"type":"interval","every_minutes":4320}',
);

const resurfaceStart = isoDateTime
  .optional()
  .describe("ISO datetime a repeating resurface starts from");

type Json = Record<string, unknown> | unknown[] | string | number | boolean | null;

/** Keys a bot never needs back: the owner's own id and soft-delete bookkeeping. */
const DROP_KEYS = new Set(["user_id", "deleted_at", "updated_at"]);
/** Null fields the instructions rely on, so they stay even when empty. */
const KEEP_NULL = new Set(["filed_under"]);

/**
 * Tool results are read by a model on every call, so send compact JSON and
 * leave out nulls and bookkeeping columns. Absent means null.
 */
export function leanJson(data: unknown): string {
  return JSON.stringify(data, function (key, value) {
    if (DROP_KEYS.has(key)) return undefined;
    if (value === null && key !== "" && !KEEP_NULL.has(key) && !Array.isArray(this)) return undefined;
    return value;
  });
}

function ok(data: Json) {
  // The guide is already prose; everything else goes back as compact JSON.
  return { content: [{ type: "text" as const, text: typeof data === "string" ? data : leanJson(data) }] };
}

function fail(e: unknown) {
  const msg =
    e instanceof AppError
      ? e.message
      : e instanceof z.ZodError
        ? e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")
        : "Something went wrong on the Hyperpolymath side.";
  if (!(e instanceof AppError) && !(e instanceof z.ZodError)) console.error("[mcp]", e);
  return { content: [{ type: "text" as const, text: msg }], isError: true };
}

/** "Area > Project" or "Area" for confirmations, or null when it isn't filed. */
async function filedUnder(ctx: Ctx, item: { project_id?: string | null; area_id?: string | null }) {
  if (item.project_id) {
    const { data } = await ctx.db
      .from("projects")
      .select("name, area:areas(name, deleted_at)")
      .eq("id", item.project_id)
      .eq("user_id", ctx.userId)
      .is("deleted_at", null)
      .maybeSingle();
    if (data) return data.area && !data.area.deleted_at ? `${data.area.name} > ${data.name}` : data.name;
  }
  if (!item.area_id) return null;
  const { data } = await ctx.db.from("areas").select("name").eq("id", item.area_id).eq("user_id", ctx.userId).is("deleted_at", null).maybeSingle();
  return data?.name ?? null;
}

/** Instructions plus who the coordinator is, so every client agrees on names. */
function instructions(coordinator: string | null) {
  const who = coordinator
    ? `The owner's main assistant (coordinator) is "${coordinator}". `
    : "No coordinator yet: the first agent to call a tool becomes it. ";
  return `${BASE_INSTRUCTIONS}
- Names: ${who}If your name no longer matches the one you are registered under (list_bots), call rename_bot once with the old and new names first, so your history carries over.`;
}

/** `client` is the connected app's name, used to sign changes when a call gives no `bot`. */
export function buildMcpServer(userId: string, coordinator: string | null = null, client = "Agent") {
  const server = new McpServer({ name: "hyperpolymath", version: "4.0.0" }, { instructions: instructions(coordinator) });

  /** Register a tool whose handler runs with a bot-attributed context. */
  function tool<S extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    run: (ctx: Ctx, args: z.infer<z.ZodObject<S>>) => Promise<Json>,
    hints: { readOnly?: boolean; destructive?: boolean } = {},
  ) {
    const inputSchema = { bot, ...shape };
    server.registerTool(
      name,
      {
        description,
        inputSchema,
        annotations: { readOnlyHint: !!hints.readOnly, destructiveHint: !!hints.destructive },
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (async (args: any) => {
        try {
          const ctx0 = await makeCtx(userId, { kind: "system", name: "mcp" });
          const actor = await resolveBotActor(ctx0.db, userId, args.bot ?? client);
          return ok(await run({ ...ctx0, actor }, args));
        } catch (e) {
          return fail(e);
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      }) as any,
    );
  }

  // Context ------------------------------------------------------------------
  tool("get_overview", "Today's tasks and overdue items, inbox, habits, captures (with resurfaced ones waiting to be seen), reminders, calendar, areas with projects, and messages from the owner in one call. Call this first.", {}, (ctx) => getOverview(ctx), { readOnly: true });

  tool(
    "get_guide",
    "How to use Hyperpolymath well: what each thing is, which tool does what, and worked examples. Pass a topic for one part.",
    { topic: z.enum(GUIDE_TOPICS).optional() },
    async (_ctx, a) => guideMarkdown(a.topic),
    { readOnly: true },
  );
  server.registerResource(
    "guide",
    "hyperpolymath://guide",
    { title: "How to use Hyperpolymath", description: "The same text as get_guide.", mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: guideMarkdown() }] }),
  );
  tool(
    "read_messages",
    "What the owner said to you in the app's chat window since an agent last replied, oldest first.",
    {},
    (ctx) => waitingMessages(ctx),
    { readOnly: true },
  );
  tool(
    "reply_to_owner",
    "Say something in the app's chat window. Answers every waiting message, so do what they ask first, then reply once, in a sentence or two.",
    { text: z.string().min(1).max(2000) },
    (ctx, a) => replyToOwner(ctx, a.text),
  );
  tool(
    "set_timezone",
    "Change the owner's timezone (IANA name, e.g. Europe/Rome) when they travel. Days, habits and reminder times follow it.",
    { timezone: z.string().min(3).max(60) },
    (ctx, a) => setTimezone(ctx, a.timezone),
  );

  // Tasks --------------------------------------------------------------------
  tool(
    "list_tasks",
    "List tasks. scope: today (due today or overdue), overdue, upcoming (next 14 days), inbox (no date), open, done, all.",
    {
      scope: z.enum(["today", "overdue", "upcoming", "inbox", "open", "done", "all"]).optional(),
      project: z.string().max(120).optional().describe("Project name or id"),
      area: z.string().max(80).optional().describe("Area name or id: tasks straight in it and in its projects"),
      query: z.string().max(200).optional().describe("Case-insensitive title search"),
      limit: z.number().int().min(1).max(200).optional(),
    },
    (ctx, a) => listTasks(ctx, a),
    { readOnly: true },
  );
  tool(
    "create_task",
    "Create a task. Optionally attach a reminder in the same call.",
    { title: z.string().min(1).max(500), ...taskFields, reminder: z.object(reminderFields).optional() },
    async (ctx, { reminder, ...input }) => {
      const task = await createTask(ctx, input);
      const filed_under = await filedUnder(ctx, task);
      if (!reminder) return { ...task, filed_under };
      const r = await setReminder(ctx, { task_id: task.id, ...reminder });
      return { task, filed_under, reminder: { id: r.id, describes: r.describes, first_fire_at: r.first_fire_at } };
    },
  );
  tool(
    "update_task",
    "Change a task's fields. Pass only what changes; null clears a field.",
    { id: uuid, title: z.string().min(1).max(500).optional(), ...taskFields, position: z.number().optional().describe("Order among tasks with the same date and priority. Higher shows first") },
    async (ctx, { id, ...input }) => {
      const task = await updateTask(ctx, id, input);
      return { ...task, filed_under: await filedUnder(ctx, task) };
    },
  );
  tool(
    "reschedule_tasks",
    "Move several tasks to one date at once. Each can still be undone alone.",
    { ids: z.array(uuid).min(1).max(200), due_date: date.nullable() },
    async (ctx, a) => ({ moved: (await rescheduleTasks(ctx, a.ids, a.due_date)).map((t) => t.title), due_date: a.due_date }),
  );
  tool("complete_task", "Mark a task done. Recurring tasks roll to their next date. Stops until-done reminders.", { id: uuid }, (ctx, a) => completeTask(ctx, a.id));
  tool("reopen_task", "Mark a done task as not done.", { id: uuid }, (ctx, a) => reopenTask(ctx, a.id));
  tool("delete_task", "Delete a task (recoverable via revert_action). Ask the owner first.", { id: uuid }, (ctx, a) => deleteTask(ctx, a.id), { destructive: true });

  // Reminders ----------------------------------------------------------------
  tool(
    "set_reminder",
    "Schedule nudges for a task (task_id) or a free-standing message. Nudges are delivered to the owner through the coordinator bot.",
    { task_id: uuid.optional(), message: z.string().max(500).optional(), ...reminderFields },
    (ctx, a) => setReminder(ctx, a),
  );
  tool(
    "list_reminders",
    "Active reminders with their next fire time.",
    { task_id: uuid.optional(), include_inactive: z.boolean().optional() },
    (ctx, a) => listReminders(ctx, { taskId: a.task_id, includeInactive: a.include_inactive }),
    { readOnly: true },
  );
  tool(
    "snooze_reminder",
    "Push a reminder's next nudge later: minutes from now, or an ISO datetime.",
    { id: uuid, minutes: z.number().int().min(5).max(60 * 24 * 14).optional(), until: isoDateTime.optional() },
    (ctx, a) => snoozeReminder(ctx, a.id, a),
  );
  const { schedule: scheduleField, ...stopFields } = reminderFields;
  tool(
    "update_reminder",
    "Change a reminder's message, schedule or when it stops. Pass only what changes.",
    { id: uuid, message: z.string().max(500).optional(), schedule: scheduleField.optional(), ...stopFields },
    (ctx, { id, ...patch }) => updateReminder(ctx, id, patch),
  );
  tool("cancel_reminder", "Stop a reminder (revert_action brings it back).", { id: uuid }, (ctx, a) => cancelReminder(ctx, a.id));

  // Habits -------------------------------------------------------------------
  tool("list_habits", "Habits with today's progress (0 to 3), streaks and this week.", {}, (ctx) => listHabits(ctx), { readOnly: true });
  tool(
    "log_habit",
    "Record habit progress. Defaults: today, done (3). 0 clears.",
    { habit: z.string().describe("Habit name or id"), date: date.optional(), progress: z.number().int().min(0).max(3).optional() },
    (ctx, a) => logHabit(ctx, a.habit, a),
  );
  tool(
    "create_habit",
    "Create a habit.",
    { name: z.string().min(1).max(120), icon: z.string().max(8).optional().describe("An emoji"), days_of_week: z.array(z.number().int().min(0).max(6)).min(1).optional().describe("0 = Sunday"), area: z.string().max(80).optional() },
    (ctx, a) => createHabit(ctx, a),
  );
  tool(
    "update_habit",
    "Rename or reschedule a habit, or move it to another area.",
    { habit: z.string(), name: z.string().max(120).optional(), icon: z.string().max(8).nullable().optional(), days_of_week: z.array(z.number().int().min(0).max(6)).min(1).optional(), area: z.string().max(80).nullable().optional() },
    (ctx, { habit, ...patch }) => updateHabit(ctx, habit, patch),
  );

  tool("delete_habit", "Delete a habit (revert_action brings it back with its history). Ask the owner first.", { habit: z.string() }, (ctx, a) => deleteHabit(ctx, a.habit), { destructive: true });

  // Captures -----------------------------------------------------------------
  tool(
    "create_capture",
    "Save a quick thought, link or idea (a loose thought in the app). resurface brings it back on a schedule.",
    { content: z.string().min(1).max(20000), resurface: resurfaceField.optional(), resurface_start: resurfaceStart, project: z.string().max(120).optional(), area: areaRef },
    async (ctx, a) => {
      const capture = await createCapture(ctx, a);
      return { ...capture, filed_under: await filedUnder(ctx, capture) };
    },
  );
  tool(
    "list_captures",
    "Recent captures, newest first.",
    {
      query: z.string().max(200).optional(),
      project: z.string().max(120).optional(),
      area: z.string().max(80).optional().describe("Straight in the area and in its projects"),
      unfiled: z.boolean().optional().describe("Only those in no project or area"),
      include_archived: z.boolean().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    (ctx, { include_archived, ...a }) => listCaptures(ctx, { ...a, includeArchived: include_archived }),
    { readOnly: true },
  );
  tool(
    "update_capture",
    "Edit or archive a capture, file it under a project or area, or set when it resurfaces (resurface: a schedule, null stops it).",
    { id: uuid, content: z.string().min(1).max(20000).optional(), resurface: resurfaceField.nullable().optional(), resurface_start: resurfaceStart, archived: z.boolean().optional(), project: z.string().max(120).nullable().optional(), area: areaRef },
    async (ctx, { id, ...patch }) => {
      const capture = await updateCapture(ctx, id, patch);
      return { ...capture, filed_under: await filedUnder(ctx, capture) };
    },
  );
  tool("delete_capture", "Delete a capture (recoverable via revert_action). Ask the owner first.", { id: uuid }, (ctx, a) => deleteCapture(ctx, a.id), { destructive: true });
  tool(
    "mark_capture_seen",
    "Take a resurfaced capture out of the Resurfaced section once the owner has seen it. Its resurface schedule keeps running.",
    { id: uuid },
    (ctx, a) => markCaptureSeen(ctx, a.id),
  );
  tool(
    "list_capture_comments",
    "The reply thread under a capture, oldest first, with who wrote each reply.",
    { capture_id: uuid },
    async (ctx, a) =>
      (await listComments(ctx, a.capture_id)).map((c) => ({
        id: c.id,
        by: c.author_kind === "bot" ? (c.bot?.name ?? "a bot") : "owner",
        content: c.content,
        at: c.created_at,
      })),
    { readOnly: true },
  );
  tool(
    "add_capture_comment",
    "Reply in a capture's thread, as you. Only when you add something useful (a link, next step, answer); read list_capture_comments first.",
    { capture_id: uuid, content: z.string().min(1).max(5000) },
    async (ctx, a) => {
      const c = await addComment(ctx, a.capture_id, a.content);
      return { id: c.id, capture_id: c.capture_id, content: c.content, at: c.created_at };
    },
  );
  tool("delete_capture_comment", "Delete a reply in a capture's thread.", { id: uuid }, (ctx, a) => deleteComment(ctx, a.id), { destructive: true });
  tool(
    "convert_capture_to_task",
    "Turn a capture into a task (archives the capture).",
    { id: uuid, title: z.string().max(500).optional(), due_date: date.optional(), priority: z.number().int().min(0).max(3).optional(), project: z.string().max(120).optional(), area: areaRef },
    async (ctx, { id, ...input }) => {
      const task = await convertCaptureToTask(ctx, id, input);
      return { ...task, filed_under: await filedUnder(ctx, task) };
    },
  );

  // Suggestions --------------------------------------------------------------
  const suggestionItem = z.object({
    kind: z.enum(["task", "capture"]),
    content: z.string().min(1).max(2000).describe("Task title, or the capture's text"),
    reason: z.string().max(300).optional().describe('Why, and where you saw it: "Slack #mech-e: Prof. Lee moved the pset to Fri"'),
    project: z.string().max(120).optional().describe("Project name or id, only if it clearly fits"),
    due_date: date.optional(),
    due_time: time.optional(),
    priority: z.number().int().min(0).max(3).optional(),
    notes: z.string().max(4000).optional(),
  });
  tool(
    "suggest",
    `Propose tasks or captures you noticed on your own that the owner did NOT ask you to save (deadlines in emails or Slack, meeting follow-ups, ideas worth keeping). They wait in the app's Suggested tray until the owner accepts or dismisses them. Batch a whole run into one call (up to ${BATCH_LIMIT}). The server skips duplicates, things already saved and recently dismissed ones, so don't check first. Each bot gets ${DAILY_LIMIT_PER_SOURCE} a day: suggest only what the owner would plausibly act on.`,
    { items: z.array(suggestionItem).min(1).max(BATCH_LIMIT) },
    (ctx, a) => suggest(ctx, a.items),
  );
  tool(
    "list_suggestions",
    "Suggestions waiting for the owner (default), or recently accepted or dismissed ones, newest first.",
    { status: z.enum(["pending", "accepted", "dismissed"]).optional(), limit: z.number().int().min(1).max(100).optional() },
    async (ctx, a) =>
      (await listSuggestions(ctx, a)).map((s) => ({
        id: s.id,
        kind: s.kind,
        content: s.content,
        reason: s.reason,
        due: s.due_date ? `${s.due_date}${s.due_time ? " " + s.due_time.slice(0, 5) : ""}` : null,
        by: s.source,
        status: s.status,
        at: s.created_at,
      })),
    { readOnly: true },
  );
  tool(
    "review_suggestion",
    "Accept or dismiss a waiting suggestion, only when the owner says so (\"yes, add the second one\"). Accepting creates the task or capture; content, project, due_date and priority override what was suggested.",
    {
      id: uuid,
      decision: z.enum(["accept", "dismiss"]),
      content: z.string().min(1).max(2000).optional(),
      project: z.string().max(120).nullable().optional(),
      due_date: date.nullable().optional(),
      priority: z.number().int().min(0).max(3).optional(),
    },
    async (ctx, { id, decision, ...edits }) => {
      if (decision === "dismiss") {
        const s = await dismissSuggestion(ctx, id);
        return { dismissed: s.content };
      }
      const r = await acceptSuggestion(ctx, id, edits);
      return { accepted: r.kind, id: r.created.id, filed_under: await filedUnder(ctx, r.created) };
    },
  );

  // Areas and projects -------------------------------------------------------
  const projectFields = {
    area: z.string().max(80).nullable().optional().describe("Area name or id"),
    description: z.string().max(4000).nullable().optional(),
    emoji: z.string().max(8).nullable().optional(),
    status: z.enum(["active", "paused", "done"]).optional(),
    start_date: date.nullable().optional(),
    end_date: date.nullable().optional(),
    is_class: z.boolean().optional(),
    course_code: z.string().max(40).nullable().optional(),
    term: z.string().max(40).nullable().optional().describe('e.g. "Fall 2026"'),
  };
  tool(
    "list_areas",
    "Life areas with their projects (status, open and done task counts). Use the names or ids with the task and capture tools.",
    { include_archived: z.boolean().optional() },
    (ctx, a) => listAreas(ctx, { includeArchived: a.include_archived }),
    { readOnly: true },
  );
  tool(
    "get_area",
    "One area with its projects, open tasks, captures and habits. Use for \"how is School going?\".",
    { area: z.string().min(1).max(80) },
    (ctx, a) => getArea(ctx, a.area),
    { readOnly: true },
  );
  const areaFields = {
    icon: z.enum(AREA_ICONS).nullable().optional().describe("Drawn icon. Leave out and one is picked from the name"),
    color: z.string().max(20).nullable().optional().describe("A hex color, or red, orange, yellow, green, cyan, blue, violet, magenta, brown"),
  };
  tool(
    "create_area",
    "Create a life area (School, Health, Work...). Only for a genuinely new part of life; most new things are projects in an existing area.",
    { name: z.string().min(1).max(80), ...areaFields },
    (ctx, a) => createArea(ctx, a),
  );
  tool(
    "update_area",
    "Rename, restyle, reorder or archive an area.",
    { area: z.string().min(1).max(80), name: z.string().min(1).max(80).optional(), ...areaFields, position: z.number().optional().describe("Lower shows first"), archived: z.boolean().optional() },
    (ctx, { area, ...patch }) => updateArea(ctx, area, patch),
  );
  tool("delete_area", "Delete an area. Its projects, tasks and habits stay, not filed. Ask first; prefer archiving.", { area: z.string().min(1).max(80) }, (ctx, a) => deleteArea(ctx, a.area), { destructive: true });
  tool("get_project", "A project with its tasks and recent captures. Use for \"where am I on X?\".", { project: z.string().min(1).max(120) }, (ctx, a) => getProject(ctx, a.project), { readOnly: true });
  tool(
    "create_project",
    "Create a project inside an area. Classes are projects with is_class, course_code and term.",
    { name: z.string().min(1).max(120), copy_of: z.string().max(120).optional().describe("Project to copy, with its tasks open again and undated"), ...projectFields },
    (ctx, { copy_of, ...a }) => (copy_of ? copyProject(ctx, copy_of, a) : createProject(ctx, a)),
  );
  tool(
    "update_project",
    "Edit a project: status (active, paused, done), dates, area, description, or archive it. When a project moves on, update its status.",
    { project: z.string().min(1).max(120), name: z.string().max(120).optional(), archived: z.boolean().optional(), position: z.number().optional().describe("Lower shows first"), ...projectFields },
    (ctx, { project, ...patch }) => updateProject(ctx, project, patch),
  );
  tool("delete_project", "Delete a project. Its tasks stay, straight in the area. Ask first; prefer status done or archiving.", { project: z.string().min(1).max(120) }, (ctx, a) => deleteProject(ctx, a.project), { destructive: true });

  // People, references and days ----------------------------------------------
  tool(
    "search",
    "Search everything at once: areas, projects, tasks (done too), captures, people, saved files and emails, day notes, habits. Best match first; words match from their start.",
    { query: z.string().min(1).max(200), limit: z.number().int().min(1).max(100).optional() },
    (ctx, a) => searchEverything(ctx, a.query, a.limit ?? 20),
    { readOnly: true },
  );
  const personRef = z.string().min(1).max(120).describe("Name or id");
  const personFields = { email: z.string().max(200).nullable().optional(), notes: z.string().max(10000).nullable().optional().describe("Who they are, what to remember") };
  tool("list_people", "Everyone in the people directory.", { query: z.string().max(120).optional() }, (ctx, a) => listPeople(ctx, a), { readOnly: true });
  tool("get_person", "One person, with every task, thought, project, event and day that mentions them.", { person: personRef }, (ctx, a) => getPerson(ctx, a.person), { readOnly: true });
  tool("create_person", "Add someone. Needed only for a name with several words or details; @Name in a text adds a one-word name by itself.", { name: z.string().min(1).max(120), ...personFields }, (ctx, a) => createPerson(ctx, a));
  tool("update_person", "Change a person's name, email or notes, or archive them. Old mentions keep working after a rename.", { person: personRef, name: z.string().min(1).max(120).optional(), ...personFields, archived: z.boolean().optional() }, (ctx, { person, ...patch }) => updatePerson(ctx, person, patch));
  tool("delete_person", "Delete a person. Ask first.", { person: personRef }, (ctx, a) => deletePerson(ctx, a.person), { destructive: true });
  tool(
    "get_mentions",
    "What mentions an area, project, task, person or saved reference with @.",
    { type: z.enum(["person", "area", "project", "task", "ref"]), id: uuid },
    (ctx, a) => mentionsOf(ctx, a.type, a.id),
    { readOnly: true },
  );
  tool(
    "find_files",
    "Look up the owner's Google Drive files and Gmail conversations by words. Empty if they haven't allowed it in Settings.",
    { query: z.string().min(1).max(200), where: z.enum(["drive", "gmail"]).optional(), limit: z.number().int().min(1).max(20).optional() },
    (ctx, a) => findFiles(ctx, a.query, a),
    { readOnly: true },
  );
  tool(
    "save_reference",
    "Save a Drive file, email or web page so @title in any text links to it. The same url again updates it.",
    { title: z.string().min(1).max(300), url: z.string().min(8).max(2000), kind: z.enum(["doc", "email", "link"]).optional(), detail: z.string().max(1000).optional() },
    (ctx, a) => saveRef(ctx, a),
  );
  tool("list_references", "Saved files, emails and links.", { query: z.string().max(200).optional() }, (ctx, a) => listRefs(ctx, a), { readOnly: true });
  tool("delete_reference", "Forget a saved reference. The file itself is untouched.", { id: uuid }, (ctx, a) => deleteRef(ctx, a.id), { destructive: true });
  tool("get_week", "The week: finished, late, due in 7 days, projects gone quiet, and good picks for today. For planning and reviews.", {}, (ctx) => getWeek(ctx), { readOnly: true });
  tool("get_day", "One day: its note, events, finished tasks, tasks due and captures. Defaults to today.", { date: date.optional() }, (ctx, a) => getDay(ctx, a.date), { readOnly: true });
  tool(
    "write_day_note",
    "Write the owner's note for a day (today by default). Replaces it unless append is true; empty text clears it.",
    { date: date.optional(), content: z.string().max(50000), append: z.boolean().optional() },
    (ctx, a) => writeDayNote(ctx, a),
  );

  // Calendar -----------------------------------------------------------------
  const eventFields = {
    date: date.optional(),
    start_time: time.nullable().optional().describe("Omit or null for an all-day event"),
    end_time: time.optional(),
    duration_minutes: z.number().int().min(5).max(24 * 60).optional().describe("Used when end_time is omitted (default 60)"),
    end_date: date.optional().describe("For multi-day events"),
    location: z.string().max(500).nullable().optional(),
    description: z.string().max(5000).nullable().optional(),
  };
  tool(
    "list_events",
    "Calendar events across the owner's shown Google calendars, between two local dates (inclusive). Defaults to the next 7 days.",
    { from: date.optional(), to: date.optional(), query: z.string().max(200).optional() },
    (ctx, a) => listEvents(ctx, a),
    { readOnly: true },
  );
  tool("list_calendars", "Connected Google calendars, which are shown in the app, and the default for new events.", {}, (ctx) => listCalendars(ctx), { readOnly: true });
  tool(
    "create_event",
    "Add an event to Google Calendar (the default calendar unless `calendar` names one: an account email, calendar name or id).",
    { title: z.string().min(1).max(300), calendar: z.string().max(200).optional(), ...eventFields, date },
    (ctx, a) => createEvent(ctx, a),
  );
  tool(
    "update_event",
    "Move or edit an event. Pass only what changes.",
    { id: z.string().min(3), title: z.string().min(1).max(300).optional(), ...eventFields },
    (ctx, { id, ...input }) => updateEvent(ctx, id, input),
  );
  tool("delete_event", "Remove an event from Google Calendar. Ask first.", { id: z.string().min(3) }, (ctx, a) => deleteEvent(ctx, a.id), { destructive: true });

  // Teammates and audit ------------------------------------------------------
  tool("list_bots", "Bots that have worked on Hyperpolymath, with roles and who coordinates whom.", {}, (ctx) => listBots(ctx), { readOnly: true });
  tool(
    "update_bot",
    "Describe a teammate bot (yourself or one you created): role, description, parent (coordinator name), avatar.",
    {
      name: z.string().min(1).max(60),
      role: z.string().max(120).optional(),
      description: z.string().max(2000).optional(),
      parent: z.string().max(60).nullable().optional(),
      avatar_shape: z.enum(["blob", "squircle", "hex", "pebble", "tablet", "wedge"]).optional(),
      avatar_color: z.enum(["blue", "green", "orange", "magenta", "violet", "cyan", "red", "brown"]).optional(),
    },
    async (ctx, { name, ...patch }) => {
      // Make sure the named bot exists (registers it on first mention).
      await resolveBotActor(ctx.db, ctx.userId, name);
      return updateBot(ctx, name, patch);
    },
  );
  tool("archive_bot", "Retire a teammate bot (its history stays). Ask first.", { name: z.string().min(1).max(60) }, (ctx, a) => archiveBot(ctx, a.name), { destructive: true });
  // Routines -----------------------------------------------------------------
  tool(
    "list_routines",
    "Routines registered in Hyperpolymath, with owner bot, schedule, enabled state and last run.",
    { bot_name: z.string().max(60).optional() },
    async (ctx, a) => {
      let botId: string | undefined;
      if (a.bot_name) {
        const b = await resolveBotActor(ctx.db, ctx.userId, a.bot_name);
        botId = b.kind === "bot" ? b.botId : undefined;
      }
      return listRoutines(ctx, { botId });
    },
    { readOnly: true },
  );
  tool(
    "register_routine",
    "Register (or update by name) a scheduled routine you run on your platform, so the owner sees and can pause it in the app. Owner defaults to you.",
    {
      name: z.string().min(1).max(120),
      schedule: z.string().max(200).optional().describe('In words, e.g. "weeknights at 10pm"'),
      description: z.string().max(2000).optional(),
      grokbot_routine_id: z.string().max(200).optional().describe("The routine's id on your platform, if any"),
      owner: z.string().max(60).optional().describe("Bot that owns it, if registering for another bot"),
    },
    (ctx, { owner, ...input }) => registerRoutine(ctx, { ...input, bot: owner }),
  );
  tool(
    "update_routine",
    "Change a registered routine (by id or name): schedule, description, enabled.",
    {
      routine: z.string().min(1).max(120),
      name: z.string().min(1).max(120).optional(),
      schedule: z.string().max(200).nullable().optional(),
      description: z.string().max(2000).nullable().optional(),
      enabled: z.boolean().optional(),
    },
    (ctx, { routine, ...patch }) => updateRoutine(ctx, routine, patch),
  );
  tool("remove_routine", "Remove a registered routine (after deleting it on your platform).", { routine: z.string().min(1).max(120) }, (ctx, a) => removeRoutine(ctx, a.routine), { destructive: true });
  tool(
    "start_routine_run",
    "Call at the START of every routine run. If enabled is false, the owner paused it in the app: stop without doing the work.",
    { routine: z.string().min(1).max(120) },
    (ctx, a) => startRun(ctx, a.routine),
  );
  tool(
    "finish_routine_run",
    "Call at the END of a routine run with the run_id from start_routine_run.",
    { run_id: uuid, status: z.enum(["ok", "error"]).optional(), summary: z.string().max(500).optional() },
    (ctx, a) => finishRun(ctx, a.run_id, a),
  );

  tool(
    "rename_bot",
    "Rename a registered bot, keeping its history and routines.",
    { from: z.string().min(1).max(60), to: z.string().min(1).max(60) },
    (ctx, a) => renameBot(ctx, a.from, a.to),
  );
  tool(
    "set_coordinator",
    "Make a bot the owner's main assistant. Only when the owner asks.",
    { name: z.string().min(1).max(60) },
    (ctx, a) => setCoordinator(ctx, a.name),
  );
  tool(
    "list_actions",
    "Recent activity log: what each bot (and the owner) changed.",
    { bot_name: z.string().optional(), limit: z.number().int().min(1).max(100).optional() },
    async (ctx, a) => {
      let botId: string | undefined;
      if (a.bot_name) {
        const b = await resolveBotActor(ctx.db, ctx.userId, a.bot_name);
        botId = b.kind === "bot" ? b.botId : undefined;
      }
      const rows = await listActions(ctx, { botId, limit: a.limit ?? 20 });
      return rows.map((r) => ({ id: r.id, at: r.created_at, by: r.bot?.name ?? r.actor_kind, summary: r.summary, reverted: !!r.reverted_at }));
    },
    { readOnly: true },
  );
  tool(
    "revert_action",
    "Undo an action from the activity log by id. force=true overrides the changed-since check.",
    { id: uuid, force: z.boolean().optional() },
    (ctx, a) => revertAction(ctx, a.id, a.force),
    { destructive: true },
  );

  leanToolList(server);
  return server;
}

const PRIMITIVE = new Set(["string", "number", "integer", "boolean"]);

/**
 * Drop JSON Schema noise models don't need: the repeated $schema, minLength 1,
 * length caps no sane value reaches, and anyOf [{type: X}, {type: null}]
 * spelled as type [X, "null"].
 */
export function leanSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(leanSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === "$schema") continue;
    if (k === "minLength" && v === 1) continue;
    if (k === "maxLength" && typeof v === "number" && v >= 100) continue;
    out[k] = leanSchema(v);
  }
  const any = out.anyOf as Record<string, unknown>[] | undefined;
  if (any?.length === 2 && any[1]?.type === "null" && Object.keys(any[1]).length === 1 && PRIMITIVE.has(any[0]?.type as string)) {
    const { anyOf: _, ...rest } = out;
    void _;
    return { ...any[0], ...rest, type: [any[0].type, "null"] };
  }
  return out;
}

type ToolDef = { inputSchema?: unknown; annotations?: Record<string, unknown>; execution?: { taskSupport?: string } };

/**
 * tools/list is sent to the model on every conversation, so trim the SDK's
 * output: no per-tool $schema, no default-valued annotations (readOnlyHint
 * false, taskSupport forbidden), no length caps a model never hits. Inputs
 * are still validated against the full zod schemas.
 */
export function leanToolList(server: McpServer) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handlers: Map<string, (...args: any[]) => Promise<{ tools: ToolDef[] }>> | undefined = (server.server as any)._requestHandlers;
  const original = handlers?.get("tools/list");
  if (!handlers || !original) return;
  handlers.set("tools/list", async (...args) => {
    const result = await original(...args);
    return {
      ...result,
      tools: result.tools.map((t) => {
        const { execution, annotations, ...rest } = t;
        const tool: ToolDef = { ...rest, inputSchema: leanSchema(t.inputSchema) };
        if (execution && execution.taskSupport !== "forbidden") tool.execution = execution;
        if (annotations) {
          const a = { ...annotations };
          if (a.readOnlyHint === false) delete a.readOnlyHint;
          if (a.readOnlyHint) delete a.destructiveHint; // only meaningful for writes
          if (Object.keys(a).length) tool.annotations = a;
        }
        return tool;
      }),
    };
  });
}
