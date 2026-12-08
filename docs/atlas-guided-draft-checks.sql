-- Isolated PostgreSQL CI only. Never use this fixture against production.
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.projects(id) values ('00000000-0000-4000-8000-000000000003');
do $$ begin
 if not (select relrowsecurity from pg_class where oid='public.calibre_atlas_layer_draft_revisions'::regclass) then raise exception 'Draft RLS missing'; end if;
 if has_table_privilege('authenticated','public.calibre_atlas_layer_draft_revisions','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('anon','public.calibre_atlas_layer_draft_revisions','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Draft table exposed'; end if;
 if (not has_table_privilege('service_role','public.calibre_atlas_layer_draft_revisions','SELECT') or not has_table_privilege('service_role','public.calibre_atlas_layer_draft_revisions','INSERT')) or has_table_privilege('service_role','public.calibre_atlas_layer_draft_revisions','UPDATE,DELETE') then raise exception 'Invalid service privileges'; end if;
end $$;
set role service_role;
insert into public.calibre_atlas_layer_draft_revisions(project_id,user_id,revision,payload) values
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001',1,'{"version":1}'),
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002',1,'{"version":1}');
do $$ begin
 begin
  insert into public.calibre_atlas_layer_draft_revisions(project_id,user_id,revision,payload) values ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001',1,'{}');
  raise exception 'Concurrent revision overwrite was allowed';
 exception when unique_violation then null;
 end;
end $$;
reset role;
