-- Disposable PostgreSQL CI only. Existing artwork queue checks run first.
do $$
begin
 if has_table_privilege('anon','public.calibre_spark_atlas_jobs','SELECT')
 or has_table_privilege('authenticated','public.calibre_spark_atlas_jobs','SELECT')
 or has_function_privilege('authenticated','public.calibre_spark_atlas_queue(text,jsonb)','EXECUTE') then raise exception 'Atlas queue permission regression'; end if;
end $$;
insert into public.project_members values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','f1111111-1111-4111-8111-111111111111','editor');
set role service_role;
do $$
declare
 uid uuid := 'f1111111-1111-4111-8111-111111111111';
 pid uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 jid uuid := 'f2222222-2222-4222-8222-222222222222';
 req jsonb := jsonb_build_object('userId',uid,'projectId',pid,'id',jid,'mode','lite','hd',false,'fullWorld',true,'meta',jsonb_build_object('label','Full world'));
 started jsonb;
 ref jsonb;
 meta jsonb;
 result jsonb;
 refund jsonb;
begin
 started:=public.calibre_spark_atlas_queue('start',req);
 if started->>'start' is distinct from 'true' or started->'job'->>'phase' is distinct from 'planning' then raise exception 'Full world did not start in planning'; end if;
 ref:=req||jsonb_build_object('createdAt',started->'job'->>'createdAt');
 if public.calibre_spark_atlas_queue('reserve',ref)->>'status' is distinct from 'stale' then raise exception 'Artwork was allowed before planning'; end if;
 if public.calibre_spark_atlas_queue('reserve_plan',ref)->>'status' is distinct from 'reserved' then raise exception 'Planning reservation failed'; end if;
 if public.calibre_spark_atlas_queue('reserve_plan',ref)->>'status' is distinct from 'stale' then raise exception 'Duplicate planning reservation'; end if;
 meta:=req->'meta'||jsonb_build_object('plan',jsonb_build_object('version',1));
 if public.calibre_spark_atlas_queue('planned',ref||jsonb_build_object('meta',meta||jsonb_build_object('label','changed'))) is distinct from 'false'::jsonb then raise exception 'Metadata changed mid-job'; end if;
 if public.calibre_spark_atlas_queue('planned',ref||jsonb_build_object('meta',meta)) is distinct from 'true'::jsonb then raise exception 'Plan not persisted'; end if;
 result:=public.calibre_spark_atlas_queue('load',ref);
 if result->>'phase' is distinct from 'rendering' or result->'meta' is distinct from meta then raise exception 'Plan not recoverable'; end if;
 if public.calibre_spark_atlas_queue('reserve_plan',ref)->>'status' is distinct from 'stale' then raise exception 'Planning replayed'; end if;
 if public.calibre_spark_atlas_queue('reserve',ref)->>'status' is distinct from 'reserved' then raise exception 'Artwork reservation failed'; end if;
 if public.calibre_spark_atlas_queue('reserve',ref)->>'status' is distinct from 'stale' then raise exception 'Artwork replayed'; end if;
 if public.calibre_spark_atlas_queue('complete',ref||jsonb_build_object('mime','image/png')) is distinct from 'true'::jsonb then raise exception 'Completion failed'; end if;
 if public.calibre_spark_atlas_queue('preview',ref)->'meta' is distinct from meta then raise exception 'Completed plan missing'; end if;
 if public.calibre_spark_atlas_queue('refunds',req) is distinct from '[]'::jsonb then raise exception 'Successful job refunded'; end if;
 -- A failed full-world render must reconcile both reservations.
 req:=req||jsonb_build_object('id','f3333333-3333-4333-8333-333333333333','mode','thinking');
 started:=public.calibre_spark_atlas_queue('start',req);ref:=req||jsonb_build_object('createdAt',started->'job'->>'createdAt');
 if public.calibre_spark_atlas_queue('reserve_plan',ref)->>'status' is distinct from 'reserved' then raise exception 'Second planning failed'; end if;
 if public.calibre_spark_atlas_queue('planned',ref||jsonb_build_object('meta',meta)) is distinct from 'true'::jsonb then raise exception 'Second plan failed'; end if;
 if public.calibre_spark_atlas_queue('reserve',ref)->>'status' is distinct from 'reserved' then raise exception 'Second artwork reservation failed'; end if;
 perform public.calibre_spark_atlas_queue('fail',ref||jsonb_build_object('error','Artwork failed'));
 result:=public.calibre_spark_atlas_queue('refunds',req);
 if jsonb_array_length(result)<>2 then raise exception 'Expected two refundable reservations'; end if;
 for refund in select * from jsonb_array_elements(result) loop
  perform public.calibre_spark_atlas_queue('settle',ref||jsonb_build_object('ledger',refund->>'ledger'));
 end loop;
 if public.calibre_spark_atlas_queue('refunds',req) is distinct from '[]'::jsonb then raise exception 'Refund not settled'; end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from public.fixture_coin_spends where ref like 'spark-atlas-plan:%')<>2
 or (select count(*) from public.fixture_coin_spends where ref like 'spark-atlas-plan:%' and action='write')<>1
 or (select count(*) from public.fixture_coin_spends where ref like 'spark-atlas-plan:%' and action='text_thinking')<>1 then raise exception 'Full-world planning billing mismatch'; end if;
end $$;
