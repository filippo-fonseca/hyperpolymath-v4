// "@Anna" in any text points at something: a person, an area, a project, a
// task, or a saved Drive file or email. The text stays plain, so it reads the
// same everywhere, and this finds the names in it. Pure, shared by the server
// (which saves the links) and the page (which draws them).

export type TargetType = "person" | "area" | "project" | "task" | "ref";
export type Target = { type: TargetType; id: string; label: string };
export type Mention = {
  start: number;
  end: number;
  /** The words after the @, as written. */
  label: string;
  /** What it points at, or null for a name nobody has met yet. */
  target: Target | null;
};

const WORDY = /[\p{L}\p{N}_]/u;
/** A new person: one capitalized word. More words come from the menu. */
const NEW_NAME = /^\p{Lu}[\p{L}\p{M}'’-]+/u;

const squash = (s: string) => s.replace(/\s+/g, "");

/** "AnnaRossi" is Anna Rossi. "McDonald" stays one word. */
export function nameFromHandle(handle: string): string {
  if (!/^\p{Lu}\p{Ll}+(\p{Lu}\p{Ll}+)+$/u.test(handle) || /^(Mc|Mac|De|Di|Le|La)\p{Lu}\p{Ll}+$/u.test(handle)) return handle;
  return handle.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2");
}

/** Every @name in the text, in order. Earlier targets win a tie, longer names always do. */
export function findMentions(text: string, targets: Target[]): Mention[] {
  const out: Mention[] = [];
  let i = text.indexOf("@");
  if (i < 0) return out;
  const names = targets
    .flatMap((t) => {
      const full = t.label.trim().toLowerCase();
      const short = squash(full);
      return short === full ? [{ t, name: full }] : [{ t, name: full }, { t, name: short }];
    })
    .filter((n) => n.name)
    .sort((a, b) => b.name.length - a.name.length);

  for (; i >= 0; i = text.indexOf("@", i + 1)) {
    // "me@example.com" is an address, not a mention.
    if (i > 0 && /[\p{L}\p{N}_.+-]/u.test(text[i - 1])) continue;
    const rest = text.slice(i + 1);
    const lower = rest.toLowerCase();
    const hit = names.find((n) => lower.startsWith(n.name) && !(rest[n.name.length] && WORDY.test(rest[n.name.length])));
    if (hit) {
      const end = i + 1 + hit.name.length;
      out.push({ start: i, end, label: text.slice(i + 1, end), target: hit.t });
      i = end - 1;
      continue;
    }
    const word = NEW_NAME.exec(rest)?.[0].replace(/['’]s$/u, "").replace(/['’-]+$/u, "");
    if (!word || word.length < 2) continue;
    out.push({ start: i, end: i + 1 + word.length, label: word, target: null });
    i += word.length;
  }
  return out;
}

export type Part = { text: string; target?: Target };

/** The text cut into plain parts and mentions that lead somewhere. */
export function splitMentions(text: string, targets: Target[]): Part[] {
  const parts: Part[] = [];
  let at = 0;
  for (const m of findMentions(text, targets)) {
    if (!m.target) continue;
    if (m.start > at) parts.push({ text: text.slice(at, m.start) });
    parts.push({ text: text.slice(m.start, m.end), target: m.target });
    at = m.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

export type Asking = { start: number; end: number; query: string };

/** The "@..." being typed at the cursor, if there is one. */
export function mentionAt(text: string, caret: number): Asking | null {
  const start = text.lastIndexOf("@", caret - 1);
  if (start < 0 || caret - start > 60) return null;
  if (start > 0 && /[\p{L}\p{N}_.+-]/u.test(text[start - 1])) return null;
  const query = text.slice(start + 1, caret);
  if (/^\s|\n|@|\s{2}/.test(query)) return null;
  return { start, end: caret, query };
}

/** Whether the typed name is finished: a known name, then more words. */
export function pastName(query: string, known: string[]): boolean {
  const q = query.toLowerCase();
  return known.some((k) => k && q.startsWith(`${k.toLowerCase()} `));
}

/** Who "@..." would add to people: up to four words, all capitalized when there is more than one. */
export function newPersonName(query: string): string | null {
  const words = query.trim().split(/\s+/);
  if (!words[0] || words.length > 4 || !words.every((w) => /^\p{L}[\p{L}\p{M}'’.-]*$/u.test(w))) return null;
  if (words.length === 1) return nameFromHandle(words[0][0].toUpperCase() + words[0].slice(1));
  return words.every((w) => /^\p{Lu}/u.test(w)) ? words.join(" ") : null;
}
