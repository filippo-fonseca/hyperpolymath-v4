"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { localDate } from "@/lib/time";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useApp } from "./context";

const TABLES = ["tasks", "habit_logs", "habits", "captures", "capture_comments", "suggestions", "bots", "actions", "reminders", "routines", "routine_runs", "areas", "projects", "people", "refs", "links", "day_notes"] as const;
/** Long enough for the rows of one change to arrive together. */
const DEBOUNCE_MS = 120;

/**
 * Listens for row changes (from Kiwi over MCP, or another device) and
 * refreshes the server-rendered data. Your own saves come back with fresh data
 * already, so a change only counts when it is newer than what is on the page,
 * and there is never more than one refresh at a time.
 */
export function RealtimeRefresh({ userId, url, anonKey }: { userId: string; url: string; anonKey: string }) {
  const router = useRouter();
  const { data, busy, nowMs } = useApp();
  const [refreshing, startRefresh] = useTransition();
  /** When the newest change was saved, and the newest one a refresh was made for. */
  const [newest, setNewest] = useState(0);
  const asked = useRef(0);
  const shown = Date.parse(data.nowIso);

  // A page left open past midnight moves on to the new day, once.
  const day = localDate(new Date(nowMs), data.tz);
  const turned = useRef(data.today);
  useEffect(() => {
    if (day <= data.today || day === turned.current) return;
    turned.current = day;
    startRefresh(() => router.refresh());
  }, [router, day, data.today]);

  useEffect(() => {
    if (busy || refreshing || newest <= Math.max(shown, asked.current)) return;
    const timer = window.setTimeout(() => {
      asked.current = newest;
      startRefresh(() => router.refresh());
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [router, busy, refreshing, newest, shown]);

  useEffect(() => {
    const supabase = supabaseBrowser(url, anonKey);
    let cancelled = false;
    const changed = (c: { commit_timestamp: string }) => {
      const at = Date.parse(c.commit_timestamp);
      setNewest((n) => Math.max(n, Number.isNaN(at) ? Date.now() : at));
    };

    const channel = supabase.channel(`dashboard:${userId}`);
    for (const table of TABLES) {
      channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${userId}` }, changed);
    }

    void (async () => {
      // Realtime enforces RLS with the signed-in user's token.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel.subscribe();
    })();

    // Catch up after the tab was hidden or the device slept.
    const onVisible = () => {
      if (document.visibilityState === "visible") startRefresh(() => router.refresh());
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [router, userId, url, anonKey]);

  return null;
}
