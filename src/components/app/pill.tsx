"use client";

import type { CSSProperties, ReactNode } from "react";
import { areaTint, inkOn } from "@/lib/area-icons";
import type { CalendarEvent } from "@/lib/dashboard-types";
import { dueLabel, timeLabel } from "@/lib/format";
import { useApp } from "./context";
import { drag } from "./drag";
import { To } from "./nav";

// Solid pills for the things on a page: events, dates, projects, people.
// Words you read stay plain text, and things you can point at get a pill.

const EVENT_COLOR = "#0000ee";

/** A pill's color, with text that reads on it. */
export const tinted = (color: string) => ({ "--tint": color, "--ink": inkOn(color) }) as CSSProperties;

export function Pill({ children, color, className = "" }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span className={`pill ${className}`} style={color ? tinted(color) : undefined}>
      {children}
    </span>
  );
}

/** Red when late, yellow today, grey after that. */
export const dueLook = (date: string, today: string) => `pill due${date < today ? " late" : date === today ? " now" : ""}`;
export const dueWords = (date: string, time: string | null | undefined, today: string) => `${dueLabel(date, today)}${time && date >= today ? ` ${timeLabel(time)}` : ""}`;

/** When something is due. */
export function DuePill({ date, time }: { date: string; time?: string | null }) {
  const { data } = useApp();
  return <span className={dueLook(date, data.today)}>{dueWords(date, time, data.today)}</span>;
}

/** A project, in the color of its area. */
export function ProjectPill({ project, area }: { project: { id: string; name: string }; area?: string | null }) {
  const { data } = useApp();
  const home = area ? data.areas.areas.find((a) => a.id === area) : undefined;
  return (
    <To view={{ k: "project", id: project.id }} className="pill" style={home ? tinted(areaTint(home)) : undefined} {...drag("project", project.id, project.name)}>
      {project.name}
    </To>
  );
}

/** An area, in its own color. */
export function AreaPill({ id, name }: { id: string; name: string }) {
  const { data } = useApp();
  const area = data.areas.areas.find((a) => a.id === id);
  return (
    <To view={{ k: "area", id }} className="pill" style={area ? tinted(areaTint(area)) : undefined}>
      {name}
    </To>
  );
}

/** What an event looks like everywhere: a block in its Google Calendar color, time first. */
export const eventLook = (e: CalendarEvent) => ({ className: "pill event", style: tinted(e.color ?? EVENT_COLOR) });

export function EventText({ time, children }: { time: string | null; children: ReactNode }) {
  return (
    <>
      {time && <small>{time}</small>}
      <span>{children}</span>
    </>
  );
}
