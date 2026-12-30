// How well a name fits what was typed. Shared by the @ menu and Command+K.

const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** 0 for no match. Every typed word has to start a word of the text; an exact or leading match counts for more. */
export function fit(text: string, query: string): number {
  const asked = words(query);
  if (!asked.length) return 0;
  const has = words(text);
  const left = [...has];
  for (const w of asked) {
    const at = left.findIndex((h) => h.startsWith(w));
    if (at < 0) return 0;
    left.splice(at, 1);
  }
  const whole = has.join(" ");
  const typed = asked.join(" ");
  if (whole === typed) return 4;
  if (whole.startsWith(typed)) return 3;
  if (has[0].startsWith(asked[0])) return 2;
  return 1;
}

/** The ones that fit, best first. Ties keep the order they came in. */
export function best<T>(items: T[], text: (item: T) => string, query: string, limit = Infinity): T[] {
  return items
    .map((item, i) => ({ item, i, score: fit(text(item), query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.item);
}
