"use server";

import { z } from "zod";
import { getCapture, withCommentCounts } from "@/server/captures";
import { getDay, writeDayNote } from "@/server/days";
import { listEvents } from "@/server/google/calendar";
import { findFiles } from "@/server/google/files";
import { mentionsOf } from "@/server/links";
import { createPerson, deletePerson, updatePerson } from "@/server/people";
import { deleteRef, saveRef } from "@/server/refs";
import { searchEverything } from "@/server/search";
import { getTask } from "@/server/tasks";
import { addDays, localDate } from "@/lib/time";
import { asUser, readAsUser } from "./run";

// People, references, day notes, and finding things.

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const query = z.string().max(200);
const personFields = {
  email: z.string().trim().max(200).nullable().optional(),
  notes: z.string().max(10_000).nullable().optional(),
};

export async function createPersonAction(input: { name: string; email?: string | null; notes?: string | null }, newId?: string) {
  return asUser((ctx) => createPerson(ctx, z.object({ name: z.string().trim().min(1).max(120), ...personFields }).parse(input), { id: id.optional().parse(newId) }));
}

export async function updatePersonAction(personId: string, input: { name?: string; email?: string | null; notes?: string | null; archived?: boolean }) {
  return asUser((ctx) =>
    updatePerson(ctx, id.parse(personId), z.object({ name: z.string().trim().min(1).max(120).optional(), ...personFields, archived: z.boolean().optional() }).parse(input)),
  );
}

export async function deletePersonAction(personId: string) {
  return asUser((ctx) => deletePerson(ctx, id.parse(personId)));
}

export async function saveRefAction(input: { title: string; url: string; kind?: "doc" | "email" | "link"; detail?: string | null }) {
  return asUser((ctx) =>
    saveRef(
      ctx,
      z.object({ title: z.string().min(1).max(1000), url: z.string().max(2000), kind: z.enum(["doc", "email", "link"]).optional(), detail: z.string().max(1000).nullable().optional() }).parse(input),
    ),
  );
}

export async function deleteRefAction(refId: string) {
  return asUser((ctx) => deleteRef(ctx, id.parse(refId)));
}

/** What mentions something, and for a person, where the name shows up without an @. */
export async function mentionsAction(type: "person" | "area" | "project" | "task" | "ref", targetId: string, name?: string) {
  return readAsUser(async (ctx) => {
    const target = id.parse(targetId);
    const plain = name ? query.parse(name) : null;
    const [linked, hits] = await Promise.all([mentionsOf(ctx, z.enum(["person", "area", "project", "task", "ref"]).parse(type), target), plain ? searchEverything(ctx, plain, 40) : []]);
    const known = new Set([target, ...linked.map((m) => m.capture_id ?? m.id)]);
    const said = plain?.toLowerCase() ?? "";
    const named = hits.filter((h) => !known.has(h.id) && h.type !== "person" && `${h.title}\n${h.body ?? ""}`.toLowerCase().includes(said));
    return { linked, named };
  });
}

export async function searchAction(text: string) {
  return readAsUser((ctx) => searchEverything(ctx, query.parse(text), 40));
}

/** Drive files, emails and calendar events matching the words, live from Google. */
export async function searchGoogleAction(text: string, opts: { events?: boolean } = {}) {
  return readAsUser(async (ctx) => {
    const q = query.parse(text).trim();
    if (q.length < 2) return { files: [], events: [] };
    const today = localDate(ctx.now, ctx.tz);
    const [files, events] = await Promise.all([
      findFiles(ctx, q, { limit: 5 }).catch(() => []),
      opts.events ? listEvents(ctx, { from: addDays(today, -90), to: addDays(today, 180), query: q, limit: 5 }).catch(() => []) : [],
    ]);
    return { files, events: events.map((e) => ({ id: e.id, title: e.title, when: e.when })) };
  });
}

export async function getDayAction(day: string) {
  return readAsUser((ctx) => getDay(ctx, date.parse(day)));
}

export async function writeDayNoteAction(day: string, content: string) {
  return asUser((ctx) => writeDayNote(ctx, { date: date.parse(day), content: z.string().max(50_000).parse(content) }));
}

/** One task or thought that isn't on the page already, such as an old finished one. */
export async function getTaskAction(taskId: string) {
  return readAsUser((ctx) => getTask(ctx, id.parse(taskId)));
}

export async function getThoughtAction(captureId: string) {
  return readAsUser(async (ctx) => (await withCommentCounts(ctx, [await getCapture(ctx, id.parse(captureId))]))[0]);
}
