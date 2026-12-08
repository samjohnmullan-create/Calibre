-- Disposable CI only; uses the existing membership and billing fixture.
do $$
begin
 if has_table_privilege('anon','public.calibre_spark_atlas_jobs','SELECT')
 or has_table_privilege('authenticated','public.calibre_spark_atlas_jobs','SELECT')
 or has_function_privilege('anon','public.calibre_spark_atlas_queue(text,jsonb)','EXECUTE')
 or has_function_privilege('authenticated','public.calibre_spark_atlas_queue(text,jsonb)','EXECUTE')
 or not has_function_privilege('service_role','public.calibre_spark_atlas_queue(text,jsonb)','EXECUTE')
 or not (select relrowsecurity from pg_class where oid='public.calibre_spark_atlas_jobs'::regclass) then
  raise exception 'Atlas queue permissions incorrect';
 end if;
end $$;
insert into public.project_members values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','e1111111-1111-4111-8111-111111111111','editor');
set role service_role;
do $$
declare
 uid uuid := 'e1111111-1111-4111-8111-111111111111';
 pid uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 jid uuid := 'e2222222-2222-4222-8222-222222222222';
 req jsonb := jsonb_build_object('userId',uid,'projectId',pid,'id',jid,'mode','lite','hd',false,'meta',jsonb_build_object('label','World map','plan',jsonb_build_object('test',true)));
 started jsonb;
 ref jsonb;
 loaded jsonb;
 result jsonb;
 other jsonb;
 ledger text;
begin
 started:=public.calibre_spark_atlas_queue('start',req);
 if started->>'start' is distinct from 'true' then raise exception 'Atlas start failed: %',started; end if;
 if started->'job' ? 'meta' then raise exception 'Metadata leaked in start response'; end if;
 ref:=req||jsonb_build_object('createdAt',started->'job'->>'createdAt');
 if public.calibre_spark_atlas_queue('start',req)->>'start' is distinct from 'false' then raise exception 'Duplicate submission'; end if;
 if not(public.calibre_spark_atlas_queue('start',req||jsonb_build_object('id','e3333333-3333-4333-8333-333333333333'))?'error') then raise exception 'Second active job accepted'; end if;
 loaded:=public.calibre_spark_atlas_queue('load',ref);
 if loaded->>'status' is distinct from 'ready' then raise exception 'Missing input'; end if;
 other:=ref||jsonb_build_object('userId','e4444444-4444-4444-8444-444444444444');
 if public.calibre_spark_atlas_queue('load',other)->>'status' is distinct from 'denied' then raise exception 'Other user loaded input'; end if;
 if public.calibre_spark_atlas_queue('reserve',ref)->>'status' is distinct from 'reserved' then raise exception 'Reserve failed'; end if;
 if public.calibre_spark_atlas_queue('reserve',ref)->>'status' is distinct from 'stale' then raise exception 'Duplicate charge'; end if;
 if public.calibre_spark_atlas_queue('complete',ref||jsonb_build_object('mime','image/webp')) is distinct from 'true'::jsonb then raise exception 'Completion failed'; end if;
 result:=public.calibre_spark_atlas_queue('preview',req);
 if result->>'path' is distinct from loaded->>'resultPath' or result->'meta' is distinct from req->'meta' then raise exception 'Result or map metadata missing'; end if;
 if public.calibre_spark_atlas_queue('preview',other) is distinct from 'null'::jsonb then raise exception 'Other user preview'; end if;
 result:=public.calibre_spark_atlas_queue('list',req)->0;
 if result->>'status' is distinct from 'completed' or result?'meta' or result?'resultPath' then raise exception 'List scope leak'; end if;
 req:=req||jsonb_build_object('id','e3333333-3333-4333-8333-333333333333','mode','thinking');
 started:=public.calibre_spark_atlas_queue('start',req);
 ref:=req||jsonb_build_object('createdAt',started->'job'->>'createdAt');
 if public.calibre_spark_atlas_queue('reserve',ref)->>'status' is distinct from 'reserved' then raise exception 'Second reservation failed'; end if;
 perform public.calibre_spark_atlas_queue('fail',ref||jsonb_build_object('error','test failure'));
 ledger:=public.calibre_spark_atlas_queue('refunds',req)->0->>'ledger';
 if ledger is null then raise exception 'Failed job has no refund'; end if;
 perform public.calibre_spark_atlas_queue('settle',ref||jsonb_build_object('ledger',ledger));
 if public.calibre_spark_atlas_queue('refunds',req) is distinct from '[]'::jsonb then raise exception 'Refund not reconciled'; end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from public.fixture_coin_spends where ref like 'spark-atlas:%')<>2
 or (select count(*) from public.fixture_coin_spends where ref like 'spark-atlas:%' and action='map_lite')<>1
 or (select count(*) from public.fixture_coin_spends where ref like 'spark-atlas:%' and action='map')<>1 then
  raise exception 'Atlas billing action or count incorrect';
 end if;
end $$;
