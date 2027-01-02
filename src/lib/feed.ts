import type { Capture } from "./dashboard-types";

// The feed: every thought as a post, newest first. One that came back on its
// schedule goes up again, at the time it came back.

export type FeedTab = "all" | "loose" | "back";

const at = (c: Capture) => Date.parse(c.resurfaced_at ?? c.created_at);

export function feedPosts(captures: Capture[], resurfaced: Capture[], tab: FeedTab): Capture[] {
  if (tab === "back") return [...resurfaced].sort((a, b) => at(b) - at(a));
  const known = new Set(captures.map((c) => c.id));
  const all = [...captures, ...resurfaced.filter((c) => !known.has(c.id))].sort((a, b) => at(b) - at(a));
  return tab === "loose" ? all.filter((c) => !c.project_id && !c.area_id) : all;
}

/** Who wrote a thought: one of your agents, or you (from a shortcut, say). */
export function authorOf<B extends { name: string }>(source: string, bots: B[]): { bot: B | null; via: string | null } {
  const bot = bots.find((b) => b.name === source) ?? null;
  return { bot, via: bot || source === "you" ? null : source };
}

/** Text cut at its web addresses. A dot or bracket that ends the sentence is not part of one. */
export function splitUrls(text: string): { text: string; url?: string }[] {
  const out: { text: string; url?: string }[] = [];
  let from = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    let url = m[0].replace(/[.,;:!?]+$/, "");
    while (url.endsWith(")") && url.split(")").length > url.split("(").length) url = url.slice(0, -1).replace(/[.,;:!?]+$/, "");
    if (m.index > from) out.push({ text: text.slice(from, m.index) });
    out.push({ text: url, url });
    from = m.index + url.length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}
