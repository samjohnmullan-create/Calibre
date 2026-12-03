-- Disposable CI PostgreSQL only. Never execute on live Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.fixture_coin_spends(id uuid primary key default gen_random_uuid(), owner uuid, action text, ref text);
create function public.user_tier(_user uuid, _env text default null) returns integer language sql as $$ select 0 $$;
create function public.check_rate_limit(_user uuid, _bucket text, _limit integer, _window_seconds integer) returns boolean language sql as $$ select true $$;
create function public.spend_coins(_user uuid, _action text, _ref text) returns uuid
language sql security definer set search_path='' as $$
  insert into public.fixture_coin_spends(owner,action,ref) values(_user,_action,_ref) returning id
$$;

-- Minimal copies of the real membership and lore tables for worker access checks.
create table public.project_members(project_id uuid, user_id uuid, role text);
create table public.lore_entries(id uuid, project_id uuid, type text, updated_at timestamptz);
grant select on public.project_members, public.lore_entries to service_role;

create table public.user_roles(user_id uuid, role text);
grant select on public.user_roles to service_role;
