"use client";

import { useSyncExternalStore } from "react";
import { isMuted, onMuteChange, play, setMuted } from "@/lib/sounds";

/** Sound on or off. The choice is kept on this device. */
export function MuteButton({ className = "link" }: { className?: string }) {
  const muted = useSyncExternalStore(onMuteChange, isMuted, () => false);
  return (
    <button
      type="button"
      className={className}
      aria-pressed={muted}
      aria-label="Mute sounds"
      onClick={() => {
        setMuted(!muted);
        if (muted) play("save");
      }}
    >
      Sound: {muted ? "off" : "on"}
    </button>
  );
}
