// Where a task or loose thought lives. It is filed under a project, directly
// under an area, or nowhere. A live project wins; its area comes with it. When
// the project was deleted, the item falls back to its own area.

type Filed = { project_id: string | null; area_id?: string | null };
type Areas = {
  areas: { id: string; name: string; archived_at?: string | null; projects: { id: string; name: string }[] }[];
  unsorted: { id: string; name: string }[];
};

export type Place = {
  area: { id: string; name: string } | null;
  project: { id: string; name: string } | null;
};

export function placer(data: Areas): (item: Filed) => Place {
  const areas = new Map(data.areas.map((a) => [a.id, { id: a.id, name: a.name }]));
  const projects = new Map<string, Place>();
  for (const a of data.areas) for (const p of a.projects) projects.set(p.id, { area: areas.get(a.id)!, project: p });
  for (const p of data.unsorted) projects.set(p.id, { area: null, project: p });
  return (item) => {
    const viaProject = item.project_id ? projects.get(item.project_id) : undefined;
    if (viaProject) return viaProject;
    return { area: (item.area_id && areas.get(item.area_id)) || null, project: null };
  };
}

/** "Area > Project", "Area", "Project" or null when it isn't filed. */
export function placeLabel(p: Place): string | null {
  return [p.area?.name, p.project?.name].filter(Boolean).join(" > ") || null;
}
