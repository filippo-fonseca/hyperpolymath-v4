"use client";

import { useSearchParams } from "next/navigation";
import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { play } from "@/lib/sounds";

// The app is one page. What it shows comes from the address, so every view
// has a link, the back button works, and moving around never waits on a server.

export type View =
  | { k: "home" | "today" | "calendar" | "people" | "areas" | "settings" | "connect" }
  | { k: "area" | "project" | "task" | "thought" | "person" | "ref" | "day"; id: string }
  /** The map, with something in the middle of it. */
  | { k: "map"; id?: string };

const SIMPLE = ["today", "calendar", "people", "areas", "settings", "connect"] as const;
const THINGS = ["area", "project", "task", "thought", "person", "ref", "day"] as const;

export function hrefOf(v: View): string {
  if (v.k === "home") return "/";
  if (v.k === "map") return v.id ? `/?v=map&at=${v.id}` : "/?v=map";
  return "id" in v ? `/?${v.k}=${v.id}` : `/?v=${v.k}`;
}

export function parseView(params: URLSearchParams): View {
  for (const k of THINGS) {
    const id = params.get(k);
    if (id) return { k, id };
  }
  if (params.get("v") === "map") return { k: "map", id: params.get("at") ?? undefined };
  const v = SIMPLE.find((s) => s === params.get("v"));
  return { k: v ?? "home" };
}

// Kept here rather than read from the router, whose updates wait for a save in
// progress. A page that lags would file what you type next in the wrong place.
let search: string | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

function subscribe(cb: () => void) {
  const back = () => {
    search = window.location.search;
    tell();
  };
  listeners.add(cb);
  window.addEventListener("popstate", back);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("popstate", back);
    if (!listeners.size) search = null;
  };
}

export function useView(): View {
  const first = useSearchParams().toString();
  const now = useSyncExternalStore(
    subscribe,
    () => search ?? window.location.search,
    () => first,
  );
  return parseView(new URLSearchParams(now));
}

export function goTo(v: View) {
  const href = hrefOf(v);
  window.history.pushState(null, "", href);
  search = href.slice(1);
  tell();
  window.scrollTo(0, 0);
}

export function To({ view, children, className, style, current, onGo, ...data }: { view: View; children: ReactNode; className?: string; style?: CSSProperties; current?: boolean; onGo?: () => void; [data: `data-${string}`]: string }) {
  return (
    <a
      href={hrefOf(view)}
      className={className}
      {...data}
      style={style}
      aria-current={current ? "page" : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        play("click");
        onGo?.();
        goTo(view);
      }}
    >
      {children}
    </a>
  );
}
