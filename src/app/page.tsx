import { Suspense } from "react";
import { App } from "@/components/app/app";
import { Boot } from "@/components/ui/boot";
import { loadCalendar } from "@/lib/calendar-data";
import type { DashboardData } from "@/lib/dashboard-types";
import { requireUser, USER_ACTOR } from "@/lib/session";
import { localDate } from "@/lib/time";
import { listBots } from "@/server/bots";
import { listCaptures, resurfacedCaptures } from "@/server/captures";
import { makeCtx } from "@/server/ctx";
import { listHabits } from "@/server/habits";
import { listActions } from "@/server/log";
import { getProfile } from "@/server/profile";
import { listAreas } from "@/server/projects";
import { listReminders } from "@/server/reminders";
import { listRoutines } from "@/server/routines";
import { hasTimezone } from "@/server/settings";
import { listSuggestions } from "@/server/suggestions";
import { countDone, listTasks } from "@/server/tasks";

export default function Home() {
  return (
    <>
      <Boot />
      <Suspense fallback={<Loading />}>
        <Loader />
      </Suspense>
    </>
  );
}

function Loading() {
  return (
    <div className="shell">
      <header className="top">
        <span className="wordmark">Hyperpolymath</span>
      </header>
      <div className="main">
        <main className="page">
          <p className="dots" role="status">
            Loading
          </p>
        </main>
      </div>
    </div>
  );
}

async function Loader() {
  const userId = await requireUser();
  const ctx = await makeCtx(userId, USER_ACTOR);
  // Streams on its own, so a slow Google never holds up the page.
  const calendar = loadCalendar(ctx);
  const [openTasks, doneTasks, doneCount, habits, captures, resurfaced, bots, actions, reminders, routines, areas, profile, suggestions, tzSaved] = await Promise.all([
    listTasks(ctx, { scope: "open", limit: 500 }),
    listTasks(ctx, { scope: "done", limit: 200 }),
    countDone(ctx),
    listHabits(ctx),
    listCaptures(ctx, { limit: 200 }),
    resurfacedCaptures(ctx),
    listBots(ctx),
    listActions(ctx, { limit: 100 }),
    listReminders(ctx),
    listRoutines(ctx),
    listAreas(ctx, { includeArchived: true }),
    getProfile(ctx),
    listSuggestions(ctx),
    hasTimezone(ctx),
  ]);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const data: DashboardData = {
    userId,
    tz: ctx.tz,
    tzSaved,
    today: localDate(ctx.now, ctx.tz),
    nowIso: ctx.now.toISOString(),
    openTasks,
    doneTasks,
    doneCount,
    habits,
    captures,
    resurfaced,
    suggestions,
    bots,
    actions,
    reminders,
    routines,
    areas,
    profile: { display_name: profile.display_name, avatar_url: profile.avatar_url },
    realtime: url && key ? { url, key } : null,
  };
  return <App data={data} calendar={calendar} />;
}
