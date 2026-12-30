import "server-only";
import type { Ctx } from "../ctx";
import { accessToken, canReadFiles, listAccounts, type GoogleAccount } from "./oauth";

// Finding Drive files and emails by name, live from Google, so they can be
// pointed at with @. Nothing is copied here except the title and address of
// what you pick (see refs.ts).

export type FoundFile = { kind: "doc" | "email"; title: string; url: string; detail: string; account: string };

/** Drive's query language ends strings with a quote, so quotes are escaped. */
export const driveQuote = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

async function read<T>(ctx: Ctx, a: GoogleAccount, url: string): Promise<T | null> {
  const token = await accessToken(ctx.db, a);
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8_000) });
  return res.ok ? ((await res.json()) as T) : null;
}

const KINDS: Record<string, string> = {
  "application/vnd.google-apps.document": "Google Doc",
  "application/vnd.google-apps.spreadsheet": "Google Sheet",
  "application/vnd.google-apps.presentation": "Google Slides",
  "application/vnd.google-apps.folder": "Folder",
  "application/vnd.google-apps.form": "Google Form",
  "application/pdf": "PDF",
};

async function driveFiles(ctx: Ctx, a: GoogleAccount, query: string, limit: number): Promise<FoundFile[]> {
  const params = new URLSearchParams({
    q: `name contains ${driveQuote(query)} and trashed = false`,
    fields: "files(name,webViewLink,mimeType,modifiedTime)",
    orderBy: "viewedByMeTime desc",
    pageSize: String(limit),
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  const res = await read<{ files?: { name: string; webViewLink?: string; mimeType: string; modifiedTime?: string }[] }>(ctx, a, `https://www.googleapis.com/drive/v3/files?${params}`);
  return (res?.files ?? []).flatMap((f) =>
    f.webViewLink ? [{ kind: "doc" as const, title: f.name, url: f.webViewLink, detail: [KINDS[f.mimeType] ?? "File", f.modifiedTime?.slice(0, 10)].filter(Boolean).join(", "), account: a.email }] : [],
  );
}

async function emails(ctx: Ctx, a: GoogleAccount, query: string, limit: number): Promise<FoundFile[]> {
  const base = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
  const list = await read<{ messages?: { id: string; threadId: string }[] }>(ctx, a, `${base}?${new URLSearchParams({ q: query, maxResults: String(limit) })}`);
  // One line for each conversation, not each reply.
  const threads = [...new Map((list?.messages ?? []).map((m) => [m.threadId, m])).values()];
  const found = await Promise.all(
    threads.map(async (m): Promise<FoundFile | null> => {
      const msg = await read<{ payload?: { headers?: { name: string; value: string }[] } }>(ctx, a, `${base}/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`);
      if (!msg) return null;
      const header = (name: string) => msg.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";
      const sent = new Date(header("date"));
      return {
        kind: "email",
        title: header("subject") || "(no subject)",
        url: `https://mail.google.com/mail/?authuser=${encodeURIComponent(a.email)}#all/${m.threadId}`,
        detail: [`From ${header("from").replace(/\s*<[^>]*>/, "").replace(/"/g, "") || "someone"}`, Number.isNaN(sent.getTime()) ? "" : sent.toISOString().slice(0, 10)].filter(Boolean).join(", "),
        account: a.email,
      };
    }),
  );
  return found.filter((f): f is FoundFile => f !== null);
}

/** Drive files and emails matching the words, from every account that allowed it. */
export async function findFiles(ctx: Ctx, query: string, opts: { where?: "drive" | "gmail"; limit?: number } = {}): Promise<FoundFile[]> {
  const q = query.trim().slice(0, 200);
  if (!q) return [];
  const limit = Math.min(opts.limit ?? 5, 20);
  const accounts = (await listAccounts(ctx.db, ctx.userId)).filter(canReadFiles);
  const lists = await Promise.all(
    accounts.flatMap((a) => [
      opts.where === "gmail" ? [] : driveFiles(ctx, a, q, limit).catch(() => []),
      opts.where === "drive" ? [] : emails(ctx, a, q, limit).catch(() => []),
    ]),
  );
  return lists.flat();
}
