-- Disposable CI database only.
do $$
begin
  if has_table_privilege('anon','public.calibre_spark_tencent_jobs','SELECT')
    or has_table_privilege('authenticated','public.calibre_spark_tencent_jobs','SELECT')
    or has_function_privilege('anon','public.calibre_spark_tencent_queue(text,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.calibre_spark_tencent_queue(text,jsonb)','EXECUTE')
    or not has_function_privilege('service_role','public.calibre_spark_tencent_queue(text,jsonb)','EXECUTE')
    or not (select relrowsecurity from pg_class where oid='public.calibre_spark_tencent_jobs'::regclass) then
    raise exception 'Tencent queue permissions incorrect';
  end if;
end $$;
insert into public.user_roles values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','admin');
set role service_role;
do $$
declare
  uid uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  pid uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  eid uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  jid uuid := '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  req jsonb := jsonb_build_object('userId',uid,'projectId',pid,'entryId',eid,'id',jid);
  ref jsonb;
  started jsonb;
  loaded jsonb;
  result jsonb;
  other_req jsonb;
  ledger text;
begin
  started := public.calibre_spark_tencent_queue('start',req || jsonb_build_object('sheet',jsonb_build_object('name','Sheet')));
  if started->>'start' is distinct from 'true' then raise exception 'Tencent start failed: %',started; end if;
  if (started->'job') ? 'inputPath' then raise exception 'Input leaked'; end if;
  ref := req || jsonb_build_object('createdAt',started->'job'->>'createdAt');
  if public.calibre_spark_tencent_queue('start',req)->>'start' is distinct from 'false' then raise exception 'Duplicate Tencent start'; end if;
  if not (public.calibre_spark_tencent_queue('start',req||jsonb_build_object('id','22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) ? 'error') then raise exception 'Duplicate entry accepted'; end if;
  loaded := public.calibre_spark_tencent_queue('load',ref);
  if loaded->>'status' is distinct from 'ready' or loaded->>'inputPath' is distinct from started->>'inputPath' then raise exception 'Input unavailable'; end if;
  other_req := ref || jsonb_build_object('userId','dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  if public.calibre_spark_tencent_queue('load',other_req)->>'status' is distinct from 'denied' then raise exception 'Other user loaded input'; end if;
  if public.calibre_spark_tencent_queue('reserve',ref)->>'status' is distinct from 'reserved' then raise exception 'Reserve failed'; end if;
  if public.calibre_spark_tencent_queue('reserve',ref)->>'status' is distinct from 'stale' then raise exception 'Duplicate Tencent charge'; end if;
  if public.calibre_spark_tencent_queue('complete',ref||jsonb_build_object('mime','image/webp')) is distinct from 'true'::jsonb then raise exception 'Completion failed'; end if;
  result := public.calibre_spark_tencent_queue('preview',req);
  if result->>'path' is distinct from loaded->>'resultPath' or result->>'mime' is distinct from 'image/webp' then raise exception 'Private preview missing'; end if;
  if public.calibre_spark_tencent_queue('preview',other_req) is distinct from 'null'::jsonb then raise exception 'Preview scope leak'; end if;
  result := public.calibre_spark_tencent_queue('list',req)->0;
  if result->>'status' is distinct from 'completed' or result ? 'inputPath' or result ? 'resultPath' then raise exception 'List status or path leak'; end if;
  result := public.calibre_spark_tencent_queue('cleanup',req)->0;
  if result->>'kind' is distinct from 'input' or result->>'path' is distinct from loaded->>'inputPath' then raise exception 'Unsafe cleanup'; end if;

  req := req||jsonb_build_object('id','22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  started := public.calibre_spark_tencent_queue('start',req);
  ref := req||jsonb_build_object('createdAt',started->'job'->>'createdAt');
  if public.calibre_spark_tencent_queue('reserve',ref)->>'status' is distinct from 'reserved' then raise exception 'Second reserve failed'; end if;
  perform public.calibre_spark_tencent_queue('fail',ref||jsonb_build_object('error','test'));
  ledger := public.calibre_spark_tencent_queue('refunds',req)->0->>'ledger';
  if ledger is null then raise exception 'Missing refund'; end if;
  perform public.calibre_spark_tencent_queue('settle',ref||jsonb_build_object('ledger',ledger));
  if public.calibre_spark_tencent_queue('refunds',req) is distinct from '[]'::jsonb then raise exception 'Refund not settled'; end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.fixture_coin_spends where ref like 'spark-tencent:%')<>2 then raise exception 'Duplicate charge count'; end if;
end $$;
