"use client";

import { useEffect, useState } from "react";

const WORDS = ["relaxing", "1996", "almost boring", "kind of fun", "done"];
const TYPE_MS = 75;
const REST_MS = 2200;

/** The blank in the slogan, filling itself in with one word after another. */
export function Blank() {
  // Counts up through typing a word, resting on it, then the next word.
  const [at, setAt] = useState({ word: 0, letters: 0 });
  const word = WORDS[at.word];
  const full = at.letters === word.length;

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(
      () => setAt((a) => (still ? { word: 0, letters: WORDS[0].length } : full ? { word: (a.word + 1) % WORDS.length, letters: 0 } : { ...a, letters: a.letters + 1 })),
      full ? REST_MS : TYPE_MS,
    );
    return () => window.clearTimeout(t);
  }, [at, full]);

  return (
    <span className="blank" aria-hidden="true">
      {word.slice(0, at.letters)}
      <i />
    </span>
  );
}
