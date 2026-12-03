-- Isolated PostgreSQL only. Synthetic membership, chapter and coin functions; no live accounts.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.project_members(user_id uuid,project_id uuid,role text);
create table public.chapters(id uuid,project_id uuid);
create table public.audio_test_charges(id uuid default gen_random_uuid(),owner uuid,action text,ref text);
create function public.check_rate_limit(uuid,text,integer,integer) returns boolean language sql as $$ select true $$;
create function public.user_tier(uuid) returns integer language sql as $$ select 0 $$;
create function public.spend_coins(uuid,text,text) returns uuid language sql as $$ insert into public.audio_test_charges(owner,action,ref) values($1,$2,$3) returning id $$;
grant usage on schema public to service_role;
grant select,insert on public.audio_test_charges to service_role;
grant select on public.project_members,public.chapters to service_role;
insert into public.project_members values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','editor');
insert into public.chapters values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002');
