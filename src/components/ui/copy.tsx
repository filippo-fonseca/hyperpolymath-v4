"use client";

import { useState } from "react";
import { play } from "@/lib/sounds";

/** Text to copy, with its button. `long` keeps its lines and scrolls in a box. */
export function Copy({ text, label = "Copy", shown, long = false }: { text: string; label?: string; shown?: string; long?: boolean }) {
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
    <div className={long ? "copy long" : "copy"}>
      {long ? (
        <pre tabIndex={0} role="region" aria-label="Text to copy">
          {shown ?? text}
        </pre>
      ) : (
        <code>{shown ?? text}</code>
      )}
      <button type="button" className="btn" onClick={() => void copy()} aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Select it" : label}
      </button>
    </div>
  );
}
