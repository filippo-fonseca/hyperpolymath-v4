import "server-only";
import { AppError, escapeLike, must, type Ctx, type NewId, type Row, type Update } from "./ctx";
import { logAction } from "./log";
import type { AreaIcon } from "@/lib/area-icons";

// Life areas and projects. Projects sit in an area; tasks and captures sit in a
// project or straight in an area; habits sit in an area.

export type Area = Row<"areas">;
export type Project = Row<"projects">;
export type ProjectStatus = "active" | "paused" | "done";

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

export async function findArea(ctx: Ctx, idOrName: string): Promise<Area> {
  const q = ctx.db.from("areas").select().eq("user_id", ctx.userId).is("deleted_at", null);
  const { data } = isUuid(idOrName)
    ? await q.eq("id", idOrName).maybeSingle()
    : await q.ilike("name", escapeLike(idOrName.trim())).limit(1).maybeSingle();
  if (!data) throw new AppError(`No area "${idOrName}". Use list_areas.`, "not_found");
  return data;
}

export async function findProject(ctx: Ctx, idOrName: string): Promise<Project> {
  const q = ctx.db.from("projects").select().eq("user_id", ctx.userId).is("deleted_at", null);
  const { data } = isUuid(idOrName)
    ? await q.eq("id", idOrName).maybeSingle()
    : await q.ilike("name", escapeLike(idOrName.trim())).order("archived_at", { nullsFirst: true }).limit(1).maybeSingle();
  if (!data) throw new AppError(`No project "${idOrName}". Use list_areas to see projects.`, "not_found");
  return data;
}

/** Resolve a project reference to an id (null clears, undefined leaves unchanged). */
export async function projectIdFor(ctx: Ctx, ref: string | null | undefined) {
  if (ref === undefined) return undefined;
  if (ref === null || ref === "") return null;
  return (await findProject(ctx, ref)).id;
}

/**
 * Where a task or capture goes, as columns to write. A project brings its own
 * area, so area_id is only set when something sits straight in an area.
 * Undefined leaves things alone and null clears. Returns {} for no change.
 */
export async function filingFor(ctx: Ctx, input: { project?: string | null; area?: string | null }): Promise<{ project_id?: string | null; area_id?: string | null }> {
  if (input.project) {
    const project = await findProject(ctx, input.project);
    if (input.area) {
      const area = await findArea(ctx, input.area);
      if (project.area_id !== area.id) throw new AppError(`"${project.name}" isn't in ${area.name}. Pass only the project, or only the area.`);
    }
    return { project_id: project.id, area_id: null };
  }
  if (input.area) return { project_id: null, area_id: (await findArea(ctx, input.area)).id };
  const out: { project_id?: null; area_id?: null } = {};
  if (input.project === null || input.project === "") out.project_id = null;
  if (input.area === null || input.area === "") out.area_id = null;
  return out;
}

/** Ids of an area's live projects. */
export async function projectIdsIn(ctx: Ctx, areaId: string): Promise<string[]> {
  const rows = must(
    await ctx.db.from("projects").select("id").eq("user_id", ctx.userId).eq("area_id", areaId).is("deleted_at", null),
    "area projects",
  );
  return rows.map((p) => p.id);
}

/** Areas with their projects and open-task counts, in display order. */
export async function listAreas(ctx: Ctx, opts: { includeArchived?: boolean } = {}) {
  let aq = ctx.db.from("areas").select().eq("user_id", ctx.userId).is("deleted_at", null);
  let pq = ctx.db.from("projects").select().eq("user_id", ctx.userId).is("deleted_at", null);
  if (!opts.includeArchived) {
    aq = aq.is("archived_at", null);
    pq = pq.is("archived_at", null);
  }
  const [areas, projects, tasks] = await Promise.all([
    // No await in here: it would run these one after another.
    aq.order("position").order("created_at").then((r) => must(r, "list areas")),
    pq.order("position").order("created_at").then((r) => must(r, "list projects")),
    ctx.db
      .from("tasks")
      .select("project_id, area_id, status")
      .eq("user_id", ctx.userId)
      .is("deleted_at", null)
      .or("project_id.not.is.null,area_id.not.is.null")
      .limit(10_000)
      .then((r) => must(r, "task counts")),
  ]);
  const live = new Set(projects.map((p) => p.id));
  const counts = new Map<string, { open: number; done: number }>();
  for (const t of tasks) {
    const key = t.project_id && live.has(t.project_id) ? t.project_id : t.area_id;
    if (!key) continue;
    const c = counts.get(key) ?? { open: 0, done: 0 };
    if (t.status === "done") c.done++;
    else c.open++;
    counts.set(key, c);
  }
  const withCounts = projects.map((p) => ({ ...p, open_tasks: counts.get(p.id)?.open ?? 0, done_tasks: counts.get(p.id)?.done ?? 0 }));
  return {
    areas: areas.map((a) => ({
      ...a,
      /** Tasks sitting straight in the area, outside any project. */
      loose_open_tasks: counts.get(a.id)?.open ?? 0,
      projects: withCounts.filter((p) => p.area_id === a.id),
    })),
    unsorted: withCounts.filter((p) => !p.area_id || !areas.some((a) => a.id === p.area_id)),
  };
}

// Areas ---------------------------------------------------------------------

export async function createArea(ctx: Ctx, input: { name: string; emoji?: string | null; color?: string | null; icon?: AreaIcon | null }, opts: NewId = {}) {
  const name = input.name.trim();
  if (!name) throw new AppError("Area name can't be empty.");
  const area = must(
    await ctx.db
      .from("areas")
      .insert({ id: opts.id, user_id: ctx.userId, name, emoji: input.emoji ?? null, color: input.color ?? null, icon: input.icon ?? null, position: ctx.now.getTime() })
      .select()
      .single(),
    "create area",
  );
  await logAction(ctx, { tool: "create_area", entityType: "area", entityId: area.id, before: null, after: area, summary: `Created area "${name}"` });
  return area;
}

export async function updateArea(
  ctx: Ctx,
  idOrName: string,
  patch: { name?: string; emoji?: string | null; color?: string | null; icon?: AreaIcon | null; position?: number; archived?: boolean },
) {
  const before = await findArea(ctx, idOrName);
  const values: Update<"areas"> = {};
  if (patch.name !== undefined) {
    values.name = patch.name.trim();
    if (!values.name) throw new AppError("Area name can't be empty.");
  }
  if (patch.emoji !== undefined) values.emoji = patch.emoji;
  if (patch.color !== undefined) values.color = patch.color;
  if (patch.icon !== undefined) values.icon = patch.icon;
  if (patch.position !== undefined) values.position = patch.position;
  if (patch.archived !== undefined) values.archived_at = patch.archived ? ctx.now.toISOString() : null;
  const after = must(
    await ctx.db.from("areas").update(values).eq("id", before.id).eq("user_id", ctx.userId).select().single(),
    "update area",
  );
  const verb = patch.archived === true ? "Archived" : patch.archived === false ? "Restored" : "Updated";
  await logAction(ctx, { tool: "update_area", entityType: "area", entityId: before.id, before, after, summary: `${verb} area "${after.name}"` });
  return after;
}

/** Delete an area. Its projects, tasks and habits stay and show as not filed. */
export async function deleteArea(ctx: Ctx, idOrName: string) {
  const before = await findArea(ctx, idOrName);
  const after = must(
    await ctx.db.from("areas").update({ deleted_at: ctx.now.toISOString() }).eq("id", before.id).eq("user_id", ctx.userId).select().single(),
    "delete area",
  );
  await logAction(ctx, { tool: "delete_area", entityType: "area", entityId: before.id, before, after, summary: `Deleted area "${before.name}"` });
  return { deleted: before.name };
}

// Projects ------------------------------------------------------------------

export type ProjectInput = {
  name?: string;
  area?: string | null; // area name or id
  description?: string | null;
  emoji?: string | null;
  status?: ProjectStatus;
  start_date?: string | null;
  end_date?: string | null;
  is_class?: boolean;
  course_code?: string | null;
  term?: string | null;
  position?: number;
};

async function projectValues(ctx: Ctx, input: ProjectInput): Promise<Update<"projects">> {
  const v: Update<"projects"> = {};
  if (input.name !== undefined) {
    const n = input.name.trim();
    if (!n) throw new AppError("Project name can't be empty.");
    v.name = n;
  }
  if (input.area !== undefined) v.area_id = input.area ? (await findArea(ctx, input.area)).id : null;
  for (const k of ["description", "emoji", "status", "start_date", "end_date", "is_class", "course_code", "term", "position"] as const) {
    if (input[k] !== undefined) (v as Record<string, unknown>)[k] = input[k];
  }
  return v;
}

export async function createProject(ctx: Ctx, input: ProjectInput & { name: string }, opts: NewId & { tool?: string } = {}) {
  const values = await projectValues(ctx, input);
  const project = must(
    await ctx.db
      .from("projects")
      .insert({ ...values, id: opts.id, name: values.name!, user_id: ctx.userId, position: input.position ?? ctx.now.getTime() })
      .select()
      .single(),
    "create project",
  );
  await logAction(ctx, {
    tool: opts.tool ?? "create_project",
    entityType: "project",
    entityId: project.id,
    before: null,
    after: project,
    summary: `Created project "${project.name}"`,
  });
  return project;
}

export async function updateProject(ctx: Ctx, idOrName: string, input: ProjectInput & { archived?: boolean }) {
  const before = await findProject(ctx, idOrName);
  const values = await projectValues(ctx, input);
  if (input.archived !== undefined) values.archived_at = input.archived ? ctx.now.toISOString() : null;
  const after = must(
    await ctx.db.from("projects").update(values).eq("id", before.id).eq("user_id", ctx.userId).select().single(),
    "update project",
  );
  let summary = `Updated project "${after.name}"`;
  if (input.status && input.status !== before.status) summary = `Marked project "${after.name}" ${input.status}`;
  if (input.archived === true) summary = `Archived project "${after.name}"`;
  if (input.area !== undefined && after.area_id !== before.area_id) summary = `Moved project "${after.name}" to another area`;
  await logAction(ctx, { tool: "update_project", entityType: "project", entityId: before.id, before, after, summary });
  return after;
}

/** Delete a project. Its tasks and captures stay, sitting straight in its area. */
export async function deleteProject(ctx: Ctx, idOrName: string) {
  const before = await findProject(ctx, idOrName);
  if (before.area_id) {
    // They keep project_id too, so undoing the delete puts them back.
    for (const table of ["tasks", "captures"] as const) {
      const { error } = await ctx.db.from(table).update({ area_id: before.area_id }).eq("user_id", ctx.userId).eq("project_id", before.id);
      if (error) throw new AppError(`keep the project's ${table}: ${error.message}`);
    }
  }
  const after = must(
    await ctx.db.from("projects").update({ deleted_at: ctx.now.toISOString() }).eq("id", before.id).eq("user_id", ctx.userId).select().single(),
    "delete project",
  );
  await logAction(ctx, { tool: "delete_project", entityType: "project", entityId: before.id, before, after, summary: `Deleted project "${before.name}"` });
  return { deleted: before.name };
}

/** An area with its projects, everything sitting in it, and its habits. */
export async function getArea(ctx: Ctx, idOrName: string) {
  const area = await findArea(ctx, idOrName);
  const [tree, { listTasks }, { listCaptures }, { listHabits }] = await Promise.all([
    listAreas(ctx),
    import("./tasks"),
    import("./captures"),
    import("./habits"),
  ]);
  const [tasks, captures, habits] = await Promise.all([
    listTasks(ctx, { scope: "open", area: area.id, limit: 300 }),
    listCaptures(ctx, { area: area.id, limit: 50 }),
    listHabits(ctx),
  ]);
  const projects = tree.areas.find((a) => a.id === area.id)?.projects ?? [];
  return { ...area, projects, tasks, captures, habits: habits.filter((h) => h.area_id === area.id) };
}

/** A project with its open tasks and recent captures. */
export async function getProject(ctx: Ctx, idOrName: string) {
  const project = await findProject(ctx, idOrName);
  const [tasks, captures, area] = await Promise.all([
    ctx.db
      .from("tasks")
      .select()
      .eq("user_id", ctx.userId)
      .eq("project_id", project.id)
      .is("deleted_at", null)
      .order("status")
      .order("due_date", { nullsFirst: false })
      .limit(200)
      .then((r) => must(r, "project tasks")),
    ctx.db
      .from("captures")
      .select()
      .eq("user_id", ctx.userId)
      .eq("project_id", project.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(20)
      .then((r) => must(r, "project captures")),
    project.area_id
      ? ctx.db.from("areas").select("id, name, emoji").eq("id", project.area_id).maybeSingle().then((r) => r.data)
      : Promise.resolve(null),
  ]);
  return { ...project, area, tasks, captures };
}
