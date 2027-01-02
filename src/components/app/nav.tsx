"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { play } from "@/lib/sounds";

// The app is one page. What it shows comes from the address, so every view
// has a link, the back button works, and moving around never waits on a server.

export type View =
  | { k: "home" | "feed" | "today" | "week" | "calendar" | "people" | "areas" | "settings" | "connect" }
  | { k: "area" | "project" | "task" | "thought" | "person" | "ref" | "day"; id: string }
  /** The map, with something in the middle of it. */
  | { k: "map"; id?: string };

const SIMPLE = ["feed", "today", "week", "calendar", "people", "areas", "settings", "connect"] as const;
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
/** Which page of this visit you are on, and the last one you can go forward to. */
let at = 0;
let last = 0;
const LAST = "hyperpolymath:last-page";
const tell = () => listeners.forEach((l) => l());

// The pages you came through, newest last, so a deleted one can send you back.
const trail: string[] = [];
let here: string | null = null;
const current = () => hrefOf(parseView(new URLSearchParams(window.location.search)));
function moved() {
  if (here && here !== current()) trail.push(here);
  here = current();
}

function subscribe(cb: () => void) {
  here ??= current();
  const back = (e: PopStateEvent) => {
    moved();
    search = window.location.search;
    // From the event: a render in between may have numbered this page already.
    at = (e.state as { page?: number } | null)?.page ?? 0;
    tell();
    frameToTop();
  };
  if (!listeners.size) {
    at = pageNo() ?? 0;
    last = pageNo() === null ? 0 : Math.max(at, Number(readLast()));
  }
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

function readLast() {
  try {
    return sessionStorage.getItem(LAST) ?? 0;
  } catch {
    return 0;
  }
}

/** The number this page was given in the browser's history, or null on a page that has none yet. */
const pageNo = (): number | null => (window.history.state as { page?: number } | null)?.page ?? null;

/** Write this page's number in the browser's history. Next drops it when it refreshes the data. */
function numberPage() {
  if (pageNo() !== at) window.history.replaceState({ ...window.history.state, page: at }, "");
}

/** The back and forward arrows: whether each has somewhere to go, inside the app. */
export function usePages(): { back: boolean; forward: boolean } {
  const can = useSyncExternalStore(
    subscribe,
    () => (at > 0 ? 1 : 0) + (at < last ? 2 : 0),
    () => 0,
  );
  // After every render, so it is back before you can leave the page.
  useEffect(numberPage);
  return { back: (can & 1) > 0, forward: (can & 2) > 0 };
}

export function step(way: "back" | "forward") {
  numberPage();
  window.history.go(way === "back" ? -1 : 1);
}

/** On a wide screen the page scrolls inside its own frame, on a phone the whole window does. */
function toTop() {
  window.scrollTo(0, 0);
  frameToTop();
}
const frameToTop = () => document.querySelector(".app .page")?.scrollTo(0, 0);

export function goTo(v: View) {
  const href = hrefOf(v);
  // Already there: another copy in the history would make the back arrow seem stuck.
  if (href === window.location.pathname + window.location.search) return toTop();
  numberPage();
  window.history.pushState({ page: at + 1 }, "", href);
  at += 1;
  last = at;
  try {
    sessionStorage.setItem(LAST, String(last));
  } catch {
    // Private windows may refuse storage. Forward then ends at a reload.
  }
  search = href.slice(1);
  moved();
  tell();
  toTop();
}

/** Call when something is deleted. On its own page, goes back to where you were, or Home. */
export function leave(gone: View) {
  const href = hrefOf(gone);
  for (let i = trail.length - 1; i >= 0; i--) if (trail[i] === href) trail.splice(i, 1);
  if (current() !== href) return;
  const to = trail.pop() ?? "/";
  // Replaced, so the back button doesn't lead to a page that is gone.
  window.history.replaceState(null, "", to);
  search = to.slice(1);
  here = to;
  tell();
  toTop();
}

export function To({ view, children, className, style, current, onGo, label, ...data }: { view: View; children: ReactNode; className?: string; style?: CSSProperties; current?: boolean; onGo?: () => void; label?: string; [data: `data-${string}`]: string }) {
  return (
    <a
      href={hrefOf(view)}
      className={className}
      aria-label={label}
      title={label}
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
