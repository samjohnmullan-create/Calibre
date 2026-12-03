create table public.lore_entries(id uuid,project_id uuid,type text);
grant select on public.lore_entries to service_role;
insert into public.lore_entries values('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000002','instrument');
