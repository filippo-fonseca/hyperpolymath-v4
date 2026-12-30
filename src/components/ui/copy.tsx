"use client";

import { useState } from "react";
import { play } from "@/lib/sounds";

/** Text to copy, with its button. */
export function Copy({ text, label = "Copy", shown }: { text: string; label?: string; shown?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      play("save");
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2000);
  };
  return (
    <div className="copy">
      <code>{shown ?? text}</code>
      <button type="button" className="btn" onClick={() => void copy()} aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Select it" : label}
      </button>
    </div>
  );
}
