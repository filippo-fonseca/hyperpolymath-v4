-- People, references and a note for each day, plus who mentions what.
-- Additive only. Same rules as every other table: the owner can read their
-- rows through RLS (for Realtime), and only the server writes.

create extension if not exists pg_trgm with schema extensions;

create table public.people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 120),
  -- Names they had before, which old mentions still use.
  aliases text[] not null default '{}',
  email text,
  notes text,
  created_by text not null default 'you',
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index people_user_idx on public.people (user_id, lower(name)) where deleted_at is null;

-- Things that live elsewhere and were pointed at: a Drive file, an email, a link.
create table public.refs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('doc', 'email', 'link')),
  title text not null check (length(title) between 1 and 300),
  url text not null,
  detail text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index refs_url_idx on public.refs (user_id, url) where deleted_at is null;

create table public.day_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  date date not null,
  content text not null default '',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

-- One row for each "this mentions that". Rewritten whenever the source is saved.
-- Ids are text because calendar events have Google's ids, not ours.
create table public.links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  source_type text not null check (source_type in ('task', 'capture', 'capture_comment', 'project', 'person', 'day_note', 'event')),
  source_id text not null,
  -- Only for events, whose text isn't in this database.
  source_title text,
  source_date date,
  target_type text not null check (target_type in ('person', 'area', 'project', 'task', 'ref')),
  target_id uuid not null,
  -- The words after the @, so an old mention still works after a rename.
  label text not null,
  created_at timestamptz not null default now(),
  unique (user_id, source_type, source_id, target_type, target_id)
);
create index links_target_idx on public.links (user_id, target_type, target_id);

create trigger people_touch before update on public.people for each row execute function public.touch_updated_at();
create trigger refs_touch before update on public.refs for each row execute function public.touch_updated_at();
create trigger day_notes_touch before update on public.day_notes for each row execute function public.touch_updated_at();

alter table public.people enable row level security;
alter table public.refs enable row level security;
alter table public.day_notes enable row level security;
alter table public.links enable row level security;
create policy people_owner_read on public.people for select to authenticated using (user_id = (select auth.uid()));
create policy refs_owner_read on public.refs for select to authenticated using (user_id = (select auth.uid()));
create policy day_notes_owner_read on public.day_notes for select to authenticated using (user_id = (select auth.uid()));
create policy links_owner_read on public.links for select to authenticated using (user_id = (select auth.uid()));

alter publication supabase_realtime add table public.people, public.refs, public.day_notes, public.links;

-- Which Google permissions an account said yes to (space separated scopes).
alter table public.google_accounts add column scopes text;

-- Search. Expression indexes, so no extra column travels with every row.
create index tasks_search_idx on public.tasks using gin (to_tsvector('simple', title || ' ' || coalesce(notes, ''))) where deleted_at is null;
create index captures_search_idx on public.captures using gin (to_tsvector('simple', content)) where deleted_at is null;
create index capture_comments_search_idx on public.capture_comments using gin (to_tsvector('simple', content)) where deleted_at is null;
create index projects_search_idx on public.projects using gin (to_tsvector('simple', name || ' ' || coalesce(description, '') || ' ' || coalesce(course_code, ''))) where deleted_at is null;
create index people_search_idx on public.people using gin (to_tsvector('simple', name || ' ' || translate(coalesce(email, ''), '@.', '  ') || ' ' || coalesce(notes, ''))) where deleted_at is null;
create index refs_search_idx on public.refs using gin (to_tsvector('simple', title || ' ' || coalesce(detail, ''))) where deleted_at is null;
create index day_notes_search_idx on public.day_notes using gin (to_tsvector('simple', content)) where deleted_at is null;

-- One ranked list over everything. `q` is a tsquery with prefix words, built by
-- the server; `raw` is what was typed, so a small typo in a title still matches.
create function public.search_everything(p_user uuid, q text, raw text, max_rows int default 40)
returns table (type text, id uuid, title text, body text, parent_id uuid, done boolean, date date, updated_at timestamptz, score real)
language sql stable security invoker set search_path = '' as $$
  with query as (select to_tsquery('simple', q) as ts, lower(raw) as typed),
  hits as (
    select 'area' as type, a.id, a.name as title, null::text as body, null::uuid as parent_id, a.archived_at is not null as done, null::date as date, a.updated_at,
      to_tsvector('simple', a.name) as doc, 1.5::real as weight
    from public.areas a, query where a.user_id = p_user and a.deleted_at is null
      and (to_tsvector('simple', a.name) @@ query.ts or extensions.word_similarity(query.typed, lower(a.name)) > 0.55)
    union all
    select 'project', p.id, p.name, p.description, p.area_id, p.status = 'done' or p.archived_at is not null, null, p.updated_at,
      to_tsvector('simple', p.name || ' ' || coalesce(p.description, '') || ' ' || coalesce(p.course_code, '')), 1.4
    from public.projects p, query where p.user_id = p_user and p.deleted_at is null
      and (to_tsvector('simple', p.name || ' ' || coalesce(p.description, '') || ' ' || coalesce(p.course_code, '')) @@ query.ts or extensions.word_similarity(query.typed, lower(p.name)) > 0.55)
    union all
    select 'person', p.id, p.name, coalesce(p.email, p.notes), null, p.archived_at is not null, null, p.updated_at,
      to_tsvector('simple', p.name || ' ' || translate(coalesce(p.email, ''), '@.', '  ') || ' ' || coalesce(p.notes, '')), 1.5
    from public.people p, query where p.user_id = p_user and p.deleted_at is null
      and (to_tsvector('simple', p.name || ' ' || translate(coalesce(p.email, ''), '@.', '  ') || ' ' || coalesce(p.notes, '')) @@ query.ts or extensions.word_similarity(query.typed, lower(p.name)) > 0.5)
    union all
    select 'task', t.id, t.title, t.notes, coalesce(t.project_id, t.area_id), t.status = 'done', t.due_date, t.updated_at,
      to_tsvector('simple', t.title || ' ' || coalesce(t.notes, '')), 1.0
    from public.tasks t, query where t.user_id = p_user and t.deleted_at is null
      and (to_tsvector('simple', t.title || ' ' || coalesce(t.notes, '')) @@ query.ts or extensions.word_similarity(query.typed, lower(t.title)) > 0.6)
    union all
    select 'capture', c.id, left(c.content, 160), c.content, coalesce(c.project_id, c.area_id), c.archived_at is not null, null, c.updated_at,
      to_tsvector('simple', c.content), 0.9
    from public.captures c, query where c.user_id = p_user and c.deleted_at is null and to_tsvector('simple', c.content) @@ query.ts
    union all
    select 'capture_comment', c.capture_id, left(c.content, 160), c.content, null, false, null, c.updated_at, to_tsvector('simple', c.content), 0.7
    from public.capture_comments c join public.captures p on p.id = c.capture_id and p.deleted_at is null, query
    where c.user_id = p_user and c.deleted_at is null and to_tsvector('simple', c.content) @@ query.ts
    union all
    select 'ref', r.id, r.title, r.detail, null, false, null, r.updated_at, to_tsvector('simple', r.title || ' ' || coalesce(r.detail, '')), 1.0
    from public.refs r, query where r.user_id = p_user and r.deleted_at is null
      and (to_tsvector('simple', r.title || ' ' || coalesce(r.detail, '')) @@ query.ts or extensions.word_similarity(query.typed, lower(r.title)) > 0.6)
    union all
    select 'day_note', d.id, left(d.content, 160), d.content, null, false, d.date, d.updated_at, to_tsvector('simple', d.content), 0.9
    from public.day_notes d, query where d.user_id = p_user and d.deleted_at is null and to_tsvector('simple', d.content) @@ query.ts
    union all
    select 'habit', h.id, h.name, null, h.area_id, h.archived_at is not null, null, h.updated_at, to_tsvector('simple', h.name), 1.0
    from public.habits h, query where h.user_id = p_user
      and (to_tsvector('simple', h.name) @@ query.ts or extensions.word_similarity(query.typed, lower(h.name)) > 0.6)
  )
  select h.type, h.id, h.title, left(h.body, 300), h.parent_id, h.done, h.date, h.updated_at,
    (h.weight * (ts_rank(h.doc, query.ts) + extensions.word_similarity(query.typed, lower(h.title)))
      * case when h.done then 0.5 else 1 end
      / (1 + extract(epoch from (now() - h.updated_at)) / 31536000.0))::real as score
  from hits h, query
  order by score desc, h.updated_at desc
  limit least(max_rows, 100);
$$;
-- Only the server calls it, always for the signed-in account.
revoke all on function public.search_everything(uuid, text, text, int) from public, anon, authenticated;
grant execute on function public.search_everything(uuid, text, text, int) to service_role;
