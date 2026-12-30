"use client";

import { Glyph } from "@/components/ui/glyph";
import type { IconName } from "@/lib/area-icons";
import { play, type SoundName } from "@/lib/sounds";

const NOISES: [SoundName, string, IconName, string][] = [
  ["dial", "Sign on", "globe", "#4cc4ff"],
  ["done", "Finish", "today", "#ffee00"],
  ["message", "Message", "people", "#7fd9c4"],
  ["fanfare", "All done", "star", "#ff9a3d"],
  ["remove", "Delete", "flask", "#b48cff"],
  ["undo", "Undo", "music", "#ff7ad9"],
];

/** The sounds the app makes, as a toolbar you can press. */
export function Noises() {
  return (
    <div className="win noises">
      <h2 className="bar">It makes noises. Press them.</h2>
      <div>
        {NOISES.map(([sound, label, icon, tint]) => (
          <button key={sound} type="button" className="tool" onClick={() => play(sound)}>
            <Glyph name={icon} tint={tint} size={56} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
