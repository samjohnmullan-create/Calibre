-- Isolated SQL fixture for the actual world-audio policies. No production storage objects.
create schema auth;
create schema storage;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth,storage to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
create table public.projects(id uuid primary key);
insert into public.projects values('00000000-0000-4000-8000-000000000002');
create function public.can_edit_project(p uuid) returns boolean language sql stable as $$ select exists(select 1 from public.project_members where project_id=p and user_id=auth.uid() and role in ('owner','editor')) $$;
grant select on public.projects,public.project_members to authenticated;
grant execute on function public.can_edit_project(uuid) to authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,owner_id text,name text,metadata jsonb,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant select,insert,delete on storage.objects to authenticated,anon;
