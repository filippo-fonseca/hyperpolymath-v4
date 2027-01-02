import { parseQuickAdd, quickTask } from "./quick-add";

// Two things typed in the agent window happen right away, without an agent:
// "done laundry" and "add milk to Home". Anything else goes to the agent.

type Named = { id: string; name: string };
type Known = { today: string; tasks: { id: string; title: string; place: string | null }[]; areas: Named[]; projects: Named[] };

export type Command =
  | { do: "complete"; id: string }
  | { do: "create"; input: ReturnType<typeof quickTask> }
  | { do: "message" };

const DONE = /^(?:done(?:\s+with)?|finish(?:ed)?|completed?)\s+(.+)$/i;
const ADD = /^add\s+(.+)$/i;

export function readCommand(text: string, known: Known): Command {
  const done = DONE.exec(text.trim());
  if (done) {
    const words = done[1].toLowerCase().replace(/[.!]+$/, "").split(/\s+/).filter((w) => w !== "the" && w !== "my");
    const hits = known.tasks.filter((t) => words.every((w) => t.title.toLowerCase().includes(w)));
    // Only when it is clear which task is meant. The agent can ask; a guess can't.
    if (words.length && hits.length === 1) return { do: "complete", id: hits[0].id };
    const exact = hits.filter((t) => t.title.toLowerCase() === words.join(" "));
    return exact.length === 1 ? { do: "complete", id: exact[0].id } : { do: "message" };
  }
  const add = ADD.exec(text.trim());
  if (add) {
    let rest = add[1];
    let where: { project?: string; area?: string } = {};
    const m = /^(.*\S)\s+(?:to|under|in)\s+(.+?)[.!]?$/i.exec(rest);
    if (m) {
      const name = m[2].toLowerCase();
      const project = known.projects.find((p) => p.name.toLowerCase() === name);
      const area = known.areas.find((a) => a.name.toLowerCase() === name);
      if (area) where = { area: area.id };
      else if (project) where = { project: project.id };
      if (area || project) rest = m[1];
    }
    const q = parseQuickAdd(rest, { today: known.today, projects: known.projects });
    const input = quickTask(q, rest, known.today, { place: where });
    return { do: "create", input: { ...input, title: input.title.charAt(0).toUpperCase() + input.title.slice(1) } };
  }
  return { do: "message" };
}
