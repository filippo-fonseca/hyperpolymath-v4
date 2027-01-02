"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { play } from "@/lib/sounds";
import { useApp } from "./context";
import { step, usePages } from "./nav";

// Back and forward between pages, undo and redo of what you did. Each has a
// button here and a key that works anywhere in the app.

const SAID_MS = 3_500;

type Typed = { field: EventTarget; value: string };
const valueOf = (el: EventTarget | null) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : "");

/**
 * Whether Command+Z belongs to the text box you are in. It does once you typed
 * there, until the app empties the box because it saved what you wrote.
 */
function isWriting(typed: Typed | null) {
  const el = document.activeElement;
  return !!typed && typed.field === el && !(valueOf(el) === "" && typed.value !== "");
}

type Key = "back" | "forward" | "undo" | "redo";

function keyOf(e: KeyboardEvent): Key | null {
  const mac = /mac|iphone|ipad/i.test(navigator.platform);
  const key = e.key.toLowerCase();
  if ((mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey) {
    if (key === "z") return e.shiftKey ? "redo" : "undo";
    if (e.shiftKey) return null;
    if (mac) return key === "[" ? "back" : key === "]" ? "forward" : null;
    return key === "y" ? "redo" : null;
  }
  // On a Mac, Option with an arrow moves through text.
  if (mac || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  return key === "arrowleft" ? "back" : key === "arrowright" ? "forward" : null;
}

export function Arrows({ onGo }: { onGo: () => void }) {
  const { history } = useApp();
  const pages = usePages();
  const [said, setSaid] = useState<{ text: string } | null>(null);

  const go = (way: "back" | "forward") => {
    play("click");
    onGo();
    step(way);
  };
  const change = async (way: "undo" | "redo") => {
    const did = await history.step(way);
    if (did) setSaid({ text: `${way === "undo" ? "Undid" : "Redid"}: ${did}` });
  };

  const press = useEffectEvent((e: KeyboardEvent, typed: Typed | null) => {
    const key = keyOf(e);
    // An open window keeps its keys to itself.
    if (!key || document.querySelector("dialog[open]")) return;
    if (key === "back" || key === "forward") {
      if (!pages[key]) return;
      e.preventDefault();
      if (!e.repeat) go(key);
      return;
    }
    if (isWriting(typed)) return;
    e.preventDefault();
    if (!e.repeat) void change(key);
  });
  useEffect(() => {
    let typed: Typed | null = null;
    const write = (e: Event) => {
      if (e.target) typed = { field: e.target, value: valueOf(e.target) };
    };
    const down = (e: KeyboardEvent) => press(e, typed);
    document.addEventListener("input", write, true);
    window.addEventListener("keydown", down);
    return () => {
      document.removeEventListener("input", write, true);
      window.removeEventListener("keydown", down);
    };
  }, []);

  useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(null), SAID_MS);
    return () => window.clearTimeout(t);
  }, [said]);

  const button = (way: Key, label: string, keys: string, on: boolean, path: string, run: () => void) => (
    <button type="button" className="btn arrow" aria-label={label} title={`${label} (${keys})`} disabled={!on} onClick={run}>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path d={path} transform={way === "forward" || way === "redo" ? "matrix(-1 0 0 1 20 0)" : undefined} />
      </svg>
    </button>
  );
  const LEFT = "M9 3 2 10l7 7v-4h9V7H9z";
  const ROUND = "M8 2 1 8l7 6v-4h4c2 0 3 1 3 2.500S14 15 12 15H6v3h6c4 0 6.500-2 6.500-5.500S16 6 12 6H8z";

  return (
    <>
      <div className="arrows" role="group" aria-label="Back, forward, undo and redo">
        {button("back", "Back", "⌘[", pages.back, LEFT, () => go("back"))}
        {button("forward", "Forward", "⌘]", pages.forward, LEFT, () => go("forward"))}
        {button("undo", history.undo ? `Undo: ${history.undo}` : "Undo", "⌘Z", !!history.undo, ROUND, () => void change("undo"))}
        {button("redo", history.redo ? `Redo: ${history.redo}` : "Redo", "⇧⌘Z", !!history.redo, ROUND, () => void change("redo"))}
      </div>
      <div role="status" className={said ? "said up" : "sr"}>
        {said?.text}
      </div>
    </>
  );
}
