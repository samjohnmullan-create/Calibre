-- Character themes: use isolated synthetic data only.
insert into public.lore_entries values('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000002','character');
-- Complete the earlier chapter fixture without provider calls so the next test is independent.
update public.calibre_spark_audio_jobs set status='failed',payload=null where status='queued';
set role service_role;
do $$
declare
 r jsonb;
 req jsonb:='{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","entryId":"00000000-0000-4000-8000-000000000050","id":"00000000-0000-4000-8000-000000000051","audioKind":"music","payload":{"prompt":"Character theme"}}';
begin
 r:=public.calibre_spark_audio_queue('start',req||'{"audioKind":"effects"}');
 if r->>'status'<>'denied' then raise exception 'Character effects should remain disabled';end if;
 r:=public.calibre_spark_audio_queue('start',req);
 if r->>'status'<>'created' then raise exception 'Character theme rejected: %',r;end if;
end $$;
reset role;
