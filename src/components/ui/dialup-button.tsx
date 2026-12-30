"use client";

import { useSyncExternalStore } from "react";
import { dialupOn, onDialupChange, setDialup } from "@/lib/boot";
import { play } from "@/lib/sounds";

/** Whether the app dials in when it starts. The choice is kept on this device. */
export function DialupButton() {
  const on = useSyncExternalStore(onDialupChange, dialupOn, () => true);
  return (
    <button
      type="button"
      className="btn"
      aria-pressed={!on}
      aria-label="Skip the dial-up start"
      onClick={() => {
        setDialup(!on);
        play("save");
      }}
    >
      Dial-up start: {on ? "on" : "off"}
    </button>
  );
}
