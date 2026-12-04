-- Personal simulation scenarios; project editing access is checked on every operation.
create table public.calibre_universe_scenarios (
 id uuid primary key,
 project_id uuid not null references public.projects(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 parent_id uuid references public.calibre_universe_scenarios(id) on delete set null,
 revision uuid not null,
 name text not null check(char_length(name) between 1 and 120),
 scenario jsonb not null check(jsonb_typeof(scenario)='object' and octet_length(scenario::text)<=400000),
 updated_at timestamptz not null default now()
);
create index calibre_universe_scenarios_owner_idx on public.calibre_universe_scenarios(project_id,owner_id,updated_at desc);
alter table public.calibre_universe_scenarios enable row level security;
revoke all on table public.calibre_universe_scenarios from public, anon, authenticated;
grant select,insert,update,delete on table public.calibre_universe_scenarios to service_role;
