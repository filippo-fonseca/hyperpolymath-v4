// Client-safe types for dashboard data. Type-only imports from the service
// layer are erased at build time, so nothing server-only reaches the bundle.

import type { Database } from "./database.types";
import type { HabitWithStatus } from "@/server/habits";
import type { listActions } from "@/server/log";
import type { listReminders } from "@/server/reminders";
import type { listRoutines, listRuns } from "@/server/routines";
import type { CalendarEvent } from "@/server/google/calendar";
import type { listAreas } from "@/server/projects";
import type { CaptureWithCount } from "@/server/captures";
import type { CaptureComment } from "@/server/capture-comments";
import type { SuggestionWithBot } from "@/server/suggestions";

export type { CalendarEvent };

type T = Database["public"]["Tables"];

export type Task = T["tasks"]["Row"];
/** A capture with its reply count and resurface fields (resurface_schedule, resurface_next_at, resurfaced_at). */
export type Capture = CaptureWithCount;
/** A reply on a capture, with its bot (null for your own replies). */
export type { CaptureComment };
/** A plain capture row, without the reply count. */
export type CaptureRow = T["captures"]["Row"];
export type Bot = T["bots"]["Row"];
/** A task or capture a bot proposed, waiting for you in Suggested, with the bot that sent it. */
export type Suggestion = SuggestionWithBot;
export type Habit = HabitWithStatus;
export type ActionRow = Awaited<ReturnType<typeof listActions>>[number];
export type ReminderRow = Awaited<ReturnType<typeof listReminders>>[number];
export type RoutineRow = Awaited<ReturnType<typeof listRoutines>>[number];
export type RoutineRun = Awaited<ReturnType<typeof listRuns>>[number];
export type Person = T["people"]["Row"];
/** A Drive file, email or web page something points at. */
export type Ref = T["refs"]["Row"];
/** One @: which item (source) mentions which thing (target). */
export type Link = T["links"]["Row"];
export type TaskStatus = "todo" | "doing" | "done";
export type AreasData = Awaited<ReturnType<typeof listAreas>>;
export type AreaWithProjects = AreasData["areas"][number];
export type ProjectWithCounts = AreaWithProjects["projects"][number];
export type ProjectStatus = "active" | "paused" | "done";

export type DashboardData = {
  userId: string;
  tz: string;
  /** False until a timezone was ever saved, so the app can use the browser's. */
  tzSaved: boolean;
  today: string;
  nowIso: string;
  openTasks: Task[];
  /** Recently finished tasks, newest first. */
  doneTasks: Task[];
  /** Every task ever finished, for the counter. */
  doneCount: number;
  habits: Habit[];
  captures: Capture[];
  /** Captures that came back on schedule and wait in Resurfaced until marked seen, newest first. */
  resurfaced: Capture[];
  /** Tasks and captures bots proposed on their own, waiting for you to accept or dismiss, newest first. */
  suggestions: Suggestion[];
  bots: Bot[];
  actions: ActionRow[];
  reminders: ReminderRow[];
  routines: RoutineRow[];
  /** Areas (archived included) with their projects, plus projects with no area. */
  areas: AreasData;
  people: Person[];
  refs: Ref[];
  links: Link[];
  /** Whether a Google account lets @ and search look in Drive and Gmail. */
  files: boolean;
  /** Your name and photo, shown on captures and replies. */
  profile: { display_name: string | null; avatar_url: string | null };
  realtime: { url: string; key: string } | null;
};

export type CalendarAccount = {
  id: string;
  email: string;
  calendar_ids: string[];
  default_calendar_id: string;
  enabled: boolean;
  is_default: boolean;
  /** Whether it lets @ and search look in Drive and Gmail. */
  files: boolean;
};

export type CalendarData = {
  configured: boolean;
  accounts: CalendarAccount[];
  events: CalendarEvent[];
  error: string | null;
  from: string;
  to: string;
};
