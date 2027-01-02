"use server";

import { z } from "zod";
import {
  createArea,
  createProject,
  deleteArea,
  deleteProject,
  getArea,
  getProject,
  listAreas,
  updateArea,
  updateProject,
  type ProjectInput,
} from "@/server/projects";
import { copyProject } from "@/server/tasks";
import { AREA_ICONS, type AreaIcon } from "@/lib/area-icons";
import { asUser, readAsUser } from "./run";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const emoji = z.string().trim().max(16).nullable();

const areaPatch = z
  .object({
    name: z.string().trim().min(1).max(120),
    emoji,
    color: z.string().max(32).nullable(),
    icon: z.enum(AREA_ICONS).nullable(),
    position: z.number().finite(),
    archived: z.boolean(),
  })
  .partial();

const projectInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    area: id.nullable(),
    description: z.string().max(20000).nullable(),
    emoji,
    status: z.enum(["active", "paused", "done"]),
    start_date: date.nullable(),
    end_date: date.nullable(),
    is_class: z.boolean(),
    course_code: z.string().trim().max(40).nullable(),
    term: z.string().trim().max(60).nullable(),
    position: z.number().finite(),
  })
  .partial();

export async function listAreasAction(includeArchived = true) {
  return readAsUser((ctx) => listAreas(ctx, { includeArchived: !!includeArchived }));
}

export async function createAreaAction(input: { name: string; icon?: AreaIcon | null; color?: string | null }, newId?: string) {
  return asUser((ctx) => createArea(ctx, { ...areaPatch.pick({ icon: true, color: true }).parse(input), name: areaPatch.shape.name.unwrap().parse(input.name) }, { id: id.optional().parse(newId) }));
}

export async function updateAreaAction(
  areaId: string,
  patch: { name?: string; icon?: AreaIcon | null; color?: string | null; position?: number; archived?: boolean },
) {
  return asUser((ctx) => updateArea(ctx, id.parse(areaId), areaPatch.parse(patch)));
}

/** Persist a new area order: each area's position becomes its index. */
export async function reorderAreasAction(areaIds: string[]) {
  return asUser(async (ctx) => {
    const ids = z.array(id).max(200).parse(areaIds);
    const { areas } = await listAreas(ctx, { includeArchived: true });
    const current = new Map(areas.map((a) => [a.id, a.position]));
    for (const [i, aid] of ids.entries()) {
      if (current.has(aid) && current.get(aid) !== i) await updateArea(ctx, aid, { position: i });
    }
    return true;
  });
}

export async function deleteAreaAction(areaId: string) {
  return asUser((ctx) => deleteArea(ctx, id.parse(areaId)));
}

export async function createProjectAction(input: ProjectInput & { name: string }, newId?: string) {
  return asUser((ctx) => {
    const p = projectInput.parse(input);
    return createProject(ctx, { ...p, name: z.string().trim().min(1).max(200).parse(input.name) }, { id: id.optional().parse(newId) });
  });
}

/** A copy with the same tasks, open again and undated. */
export async function copyProjectAction(projectId: string, newId: string) {
  return asUser((ctx) => copyProject(ctx, id.parse(projectId), {}, { id: id.parse(newId) }));
}

export async function updateProjectAction(projectId: string, input: ProjectInput & { archived?: boolean }) {
  return asUser((ctx) =>
    updateProject(ctx, id.parse(projectId), projectInput.extend({ archived: z.boolean().optional() }).parse(input)),
  );
}

export async function deleteProjectAction(projectId: string) {
  return asUser((ctx) => deleteProject(ctx, id.parse(projectId)));
}

/** A project with its tasks (open and done) and captures, for the project page. */
export async function getProjectAction(projectId: string) {
  return readAsUser((ctx) => getProject(ctx, id.parse(projectId)));
}

/** An area with everything in it, for the area page. */
export async function getAreaAction(areaId: string) {
  return readAsUser((ctx) => getArea(ctx, id.parse(areaId)));
}
