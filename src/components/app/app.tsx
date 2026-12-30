"use client";

import { useEffect, useState } from "react";
import { setTimezoneAction } from "@/app/actions/settings";
import type { CalendarData, DashboardData } from "@/lib/dashboard-types";
import { relativeTime } from "@/lib/format";
import { play } from "@/lib/sounds";
import { viewSource } from "@/lib/view-source";
import { AreaGlyph, Glyph } from "../ui/glyph";
import { MuteButton } from "../ui/mute";
import { AgentWindow } from "./agent";
import { CalendarPage } from "./calendar";
import { ConnectPage } from "./connect";
import { AppProvider, useApp } from "./context";
import { Find } from "./find";
import { Home } from "./home";
import { To, useView, type View } from "./nav";
import { AreaPage, ProjectPage } from "./places";
import { RealtimeRefresh } from "./realtime";
import { DueReminder } from "./due-reminder";
import { SettingsPage } from "./settings";
import { Today } from "./today";

export function App({ data, calendar }: { data: DashboardData; calendar: Promise<CalendarData> }) {
  return (
    <AppProvider data={data} calendar={calendar}>
      {data.realtime && <RealtimeRefresh userId={data.userId} url={data.realtime.url} anonKey={data.realtime.key} />}
      <Shell />
    </AppProvider>
  );
}

function Shell() {
  const { data, nowMs, act } = useApp();
  const view = useView();
  const [find, setFind] = useState("");
  const [source, setSource] = useState(false);
  const query = find.trim();
  const areas = data.areas.areas.filter((a) => !a.archived_at);
  // A new account takes the timezone of the browser it first opens in.
  useEffect(() => {
    if (!data.tzSaved) void act(() => setTimezoneAction(Intl.DateTimeFormat().resolvedOptions().timeZone), { sound: null });
  }, [data.tzSaved, act]);

  const leave = () => {
    setFind("");
    setSource(false);
  };
  // The area a project belongs to stays lit in the toolbar.
  const inArea = view.k === "area" ? view.id : view.k === "project" ? data.areas.areas.find((a) => a.projects.some((p) => p.id === view.id))?.id : undefined;
  const tool = (k: "home" | "today" | "calendar", label: string, tint: string) => (
    <To view={{ k }} className="tool" current={!query && view.k === k} onGo={leave}>
      <Glyph name={k} tint={tint} />
      {label}
    </To>
  );
  const latest = data.actions.find((a) => a.actor_kind === "bot" && a.tool !== "reply_to_owner");

  return (
    <div className="shell">
      <header className="top">
        <To view={{ k: "home" }} className="wordmark" onGo={leave}>
          Hyperpolymath
        </To>
        <div className="top-right">
          <MuteButton />
          <To view={{ k: "connect" }} onGo={leave}>
            Connect
          </To>
          <To view={{ k: "settings" }} onGo={leave}>
            Settings
          </To>
          <label className="finder">
            Find
            <input className="field" type="search" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setFind("")} />
          </label>
        </div>
      </header>
      <nav aria-label="Main" className="up tools">
        {tool("home", "Home", "#fff")}
        {tool("today", "Today", "#ffee00")}
        {tool("calendar", "Calendar", "#fff")}
        {areas.map((a) => (
          <To key={a.id} view={{ k: "area", id: a.id }} className="tool" current={!query && inArea === a.id} onGo={leave}>
            <AreaGlyph area={a} />
            {a.name}
          </To>
        ))}
      </nav>
      <div className="main">
        <main className="page">
          {query ? <Find query={query} onGo={leave} /> : source ? <pre className="src">{viewSource(data, view)}</pre> : <Page view={view} />}
          <div className="foot">
            <hr />
            <div>
              <span>{latest ? `Last updated by ${latest.bot?.name ?? "your agent"} ${relativeTime(latest.created_at, nowMs)}.` : "Last updated by you."}</span>
              <button
                type="button"
                className="link"
                onClick={() => {
                  play("click");
                  setFind("");
                  setSource(!source);
                }}
              >
                {source ? "Back to the page" : "View source"}
              </button>
            </div>
          </div>
        </main>
        <AgentWindow />
      </div>
      <DueReminder />
    </div>
  );
}

function Page({ view }: { view: View }) {
  switch (view.k) {
    case "home":
      return <Home />;
    case "today":
      return <Today />;
    case "calendar":
      return <CalendarPage />;
    case "area":
      return <AreaPage key={view.id} id={view.id} />;
    case "project":
      return <ProjectPage key={view.id} id={view.id} />;
    case "connect":
      return <ConnectPage />;
    case "settings":
      return <SettingsPage />;
  }
}
