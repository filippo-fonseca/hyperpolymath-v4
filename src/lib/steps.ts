// Steps inside a task are lines of its notes: "- [ ] Buy paint" and
// "- [x] Find a brush". An agent can write them like any other note.

export type Step = { text: string; done: boolean };

const LINE = /^\s*[-*] \[([ xX])\]\s*(.*)$/;

/** A task's notes as the words and the steps in them. */
export function readSteps(notes: string | null | undefined): { text: string; steps: Step[] } {
  const steps: Step[] = [];
  const words: string[] = [];
  for (const line of (notes ?? "").split("\n")) {
    const m = LINE.exec(line);
    if (!m) words.push(line);
    else if (m[2].trim()) steps.push({ text: m[2].trim(), done: m[1] !== " " });
  }
  return { text: words.join("\n").trim(), steps };
}

/** Back into notes: the words first, then the steps. Null when there is nothing. */
export function writeSteps(text: string, steps: Step[]): string | null {
  const lines = steps.filter((s) => s.text.trim()).map((s) => `- [${s.done ? "x" : " "}] ${s.text.replace(/\s+/g, " ").trim()}`);
  return [text.trim(), lines.join("\n")].filter(Boolean).join("\n\n") || null;
}

/** The same notes with every step still to do, for a task that comes around again. */
export const freshSteps = (notes: string | null) => notes?.replace(/^(\s*[-*] \[)[xX](\])/gm, "$1 $2") ?? null;
