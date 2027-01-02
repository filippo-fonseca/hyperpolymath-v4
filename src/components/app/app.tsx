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
import { AreasPage } from "./areas";
import { CalendarPage } from "./calendar";
import { ConnectPage } from "./connect";
import { AppProvider, useApp } from "./context";
import { DayPage } from "./day";
import { FeedPage } from "./feed";
import { Home } from "./home";
import { MapPage } from "./map";
import { To, useView, type View } from "./nav";
import { Palette, openPalette } from "./palette";
import { PeoplePage, PersonPage, RefPage, TaskPage, ThoughtPage } from "./people";
import { AreaPage, ProjectPage } from "./places";
import { RealtimeRefresh } from "./realtime";
import { DragLayer, drag, drop, opens } from "./drag";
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
  const [source, setSource] = useState(false);
  const areas = data.areas.areas.filter((a) => !a.archived_at);
  // A new account takes the timezone of the browser it first opens in.
  useEffect(() => {
    if (!data.tzSaved) void act(() => setTimezoneAction(Intl.DateTimeFormat().resolvedOptions().timeZone), { sound: null });
  }, [data.tzSaved, act]);

  const leave = () => setSource(false);
  // The area a project belongs to stays lit in the toolbar.
  const inArea = view.k === "area" ? view.id : view.k === "project" ? data.areas.areas.find((a) => a.projects.some((p) => p.id === view.id))?.id : undefined;
  const tool = (k: "home" | "feed" | "today" | "calendar" | "people" | "map", label: string, tint: string) => (
    <To view={{ k }} className="tool" current={view.k === k} onGo={leave} {...(k === "today" ? drop("day", data.today) : k === "people" || k === "map" ? {} : opens)}>
      <Glyph name={k} tint={tint} />
      {label}
    </To>
  );
  const latest = data.actions.find((a) => a.actor_kind === "bot" && a.tool !== "reply_to_owner");

  return (
    <div className="shell app">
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
          <button type="button" className="field finder" aria-haspopup="dialog" onClick={openPalette}>
            Find or do anything <kbd>⌘K</kbd>
          </button>
        </div>
      </header>
      <nav aria-label="Main" className="up tools">
        {tool("home", "Home", "#fff")}
        {tool("feed", "Feed", "#9fdcff")}
        {tool("today", "Today", "#ffee00")}
        {tool("calendar", "Calendar", "#fff")}
        {tool("people", "People", "#7fd9c4")}
        {tool("map", "Map", "#cfe3ff")}
        {areas.map((a) => (
          <To key={a.id} view={{ k: "area", id: a.id }} className="tool" current={inArea === a.id} onGo={leave} {...drag("area", a.id, a.name)} {...drop("area", a.id, true)} {...opens}>
            <AreaGlyph area={a} />
            {a.name}
          </To>
        ))}
        <To view={{ k: "areas" }} className="tool last" current={view.k === "areas"} onGo={leave}>
          <Glyph name="pencil" tint="#ffee00" />
          Edit areas
        </To>
      </nav>
      <div className="main">
        <main className="page">
          {source ? <pre className="src">{viewSource(data, view)}</pre> : <Page view={view} />}
          <div className="foot">
            <hr />
            <div>
              <span>{latest ? `Last updated by ${latest.bot?.name ?? "your agent"} ${relativeTime(latest.created_at, nowMs)}.` : "Last updated by you."}</span>
              <button
                type="button"
                className="link"
                onClick={() => {
                  play("click");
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
      <DragLayer />
      <DueReminder />
      <Palette onGo={leave} />
    </div>
  );
}

function Page({ view }: { view: View }) {
  switch (view.k) {
    case "home":
      return <Home />;
    case "feed":
      return <FeedPage />;
    case "today":
      return <Today />;
    case "calendar":
      return <CalendarPage />;
    case "area":
      return <AreaPage key={view.id} id={view.id} />;
    case "project":
      return <ProjectPage key={view.id} id={view.id} />;
    case "areas":
      return <AreasPage />;
    case "people":
      return <PeoplePage />;
    case "map":
      return <MapPage key={view.id} at={view.id} />;
    case "person":
      return <PersonPage key={view.id} id={view.id} />;
    case "ref":
      return <RefPage key={view.id} id={view.id} />;
    case "task":
      return <TaskPage key={view.id} id={view.id} />;
    case "thought":
      return <ThoughtPage key={view.id} id={view.id} />;
    case "day":
      return <DayPage key={view.id} date={view.id} />;
    case "connect":
      return <ConnectPage />;
    case "settings":
      return <SettingsPage />;
  }
}
