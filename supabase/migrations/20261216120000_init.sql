-- Czas pracy: schemat bazy. Każdy użytkownik widzi i zmienia wyłącznie własne wiersze (RLS).

create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  norm numeric not null default 8 check (norm > 0) -- wymiar dnia pracy w godzinach
);

create table public.projects (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  color text not null,
  archived boolean not null default false,
  position integer not null,
  primary key (user_id, id)
);

create table public.days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  note text not null default '',
  vacation boolean not null default false,
  primary key (user_id, day)
);

-- project_id bez klucza obcego: aplikacja dopuszcza wpisy bez projektu („(bez projektu)”)
create table public.entries (
  user_id uuid not null default auth.uid(),
  day date not null,
  position integer not null,
  id text not null,
  project_id text not null default '',
  hours numeric not null default 0,
  task text not null default '',
  note text not null default '',
  primary key (user_id, day, position),
  foreign key (user_id, day) references public.days (user_id, day) on delete cascade
);

alter table public.settings enable row level security;
alter table public.projects enable row level security;
alter table public.days enable row level security;
alter table public.entries enable row level security;

create policy "własne ustawienia" on public.settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "własne projekty" on public.projects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "własne dni" on public.days for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "własne wpisy" on public.entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.settings, public.projects, public.days, public.entries from anon;
grant select, insert, update, delete on public.settings, public.projects, public.days, public.entries to authenticated;

-- Wszystkie dane użytkownika jednym zapytaniem, w formacie eksportu JSON aplikacji
create function public.load_data() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'norm', (select s.norm from public.settings s where s.user_id = auth.uid()),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color, 'archived', p.archived) order by p.position)
      from public.projects p where p.user_id = auth.uid()), '[]'),
    'days', coalesce((
      select jsonb_object_agg(to_char(d.day, 'YYYY-MM-DD'), jsonb_build_object('n', d.note, 'v', d.vacation, 'w', coalesce((
        select jsonb_agg(jsonb_build_object('id', e.id, 'p', e.project_id, 'h', e.hours, 'x', e.task, 'n', e.note) order by e.position)
        from public.entries e where e.user_id = d.user_id and e.day = d.day), '[]')))
      from public.days d where d.user_id = auth.uid()), '{}')
  )
$$;

-- Zapis zmian w jednej transakcji.
-- p_days: { "RRRR-MM-DD": dzień albo null (usuń) }; p_settings: { norm, projects } albo null (bez zmian)
create function public.save_data(p_days jsonb, p_settings jsonb default null) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if jsonb_typeof(p_settings) = 'object' then
    insert into public.settings (norm) values ((p_settings ->> 'norm')::numeric)
      on conflict (user_id) do update set norm = excluded.norm;
    delete from public.projects where user_id = auth.uid();
    insert into public.projects (id, name, color, archived, position)
      select p ->> 'id', p ->> 'name', p ->> 'color', coalesce((p ->> 'archived')::boolean, false), i
      from jsonb_array_elements(p_settings -> 'projects') with ordinality t (p, i)
      on conflict do nothing;
  end if;

  delete from public.days where user_id = auth.uid()
    and day in (select k::date from jsonb_object_keys(p_days) k); -- wpisy znikają kaskadowo
  insert into public.days (day, note, vacation)
    select k::date, coalesce(d ->> 'n', ''), coalesce((d ->> 'v')::boolean, false)
    from jsonb_each(p_days) t (k, d) where jsonb_typeof(d) = 'object';
  insert into public.entries (day, position, id, project_id, hours, task, note)
    select k::date, i, e ->> 'id', coalesce(e ->> 'p', ''), coalesce((e ->> 'h')::numeric, 0), coalesce(e ->> 'x', ''), coalesce(e ->> 'n', '')
    from jsonb_each(p_days) t (k, d), jsonb_array_elements(d -> 'w') with ordinality w (e, i)
    where jsonb_typeof(d) = 'object';
end
$$;

revoke execute on function public.load_data(), public.save_data(jsonb, jsonb) from public, anon;
grant execute on function public.load_data(), public.save_data(jsonb, jsonb) to authenticated;
