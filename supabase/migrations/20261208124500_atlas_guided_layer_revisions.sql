-- Personal cloud draft revisions. Service-role access only; application
-- endpoints check current project edit membership and scope every query.
create table if not exists public.calibre_atlas_layer_draft_revisions (
 project_id uuid not null references public.projects(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 revision integer not null check (revision > 0),
 created_at timestamptz not null default now(),
 payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=524288),
 primary key (project_id,user_id,revision)
);
alter table public.calibre_atlas_layer_draft_revisions enable row level security;
revoke all on public.calibre_atlas_layer_draft_revisions from public,anon,authenticated,service_role;
grant select,insert on public.calibre_atlas_layer_draft_revisions to service_role;
