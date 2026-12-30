-- Areas come first in v4: a task or a loose thought can sit directly in an
-- area, without a project, and an area can pick one of the app's drawn icons.
-- Additive only. Older versions of the app ignore these columns.

alter table public.tasks add column area_id uuid references public.areas (id) on delete set null;
alter table public.captures add column area_id uuid references public.areas (id) on delete set null;
alter table public.areas add column icon text;

create index tasks_area_idx on public.tasks (area_id) where deleted_at is null and area_id is not null;
create index captures_area_idx on public.captures (area_id) where deleted_at is null and area_id is not null;
