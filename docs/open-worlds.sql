create table public.calibre_open_worlds (
 project_id uuid primary key references public.projects(id) on delete cascade,
 code text not null unique check(code ~ '^[0-9a-f]{48}$'),
 revision uuid not null,
 visibility text not null check(visibility in ('private','link','members','public')),
 title text not null check(char_length(title) between 1 and 160),
 introduction text not null check(char_length(introduction)<=3000),
 theme text not null check(theme in ('hearth','parchment','midnight')),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=2000000),
 updated_at timestamptz not null default now()
);
alter table public.calibre_open_worlds enable row level security;
revoke all on table public.calibre_open_worlds from public, anon, authenticated;
grant select,insert,update,delete on table public.calibre_open_worlds to service_role;
create index calibre_open_worlds_directory_idx on public.calibre_open_worlds(updated_at desc) where visibility='public';
