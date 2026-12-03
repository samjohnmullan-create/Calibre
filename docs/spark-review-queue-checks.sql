-- Run only in disposable CI PostgreSQL after the fixture and proposal.
do $$
begin
  if has_table_privilege('anon', 'public.calibre_spark_review_jobs','SELECT')
     or has_table_privilege('authenticated', 'public.calibre_spark_review_jobs','SELECT')
     or has_function_privilege('anon','public.calibre_spark_review_queue(text,text,jsonb)','EXECUTE')
     or has_function_privilege('authenticated','public.calibre_spark_review_queue(text,text,jsonb)','EXECUTE')
     or not has_function_privilege('service_role','public.calibre_spark_review_queue(text,text,jsonb)','EXECUTE') then
    raise exception 'Queue permissions are incorrect';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.calibre_spark_review_jobs'::regclass) then
    raise exception 'RLS must be enabled';
  end if;
end $$;
set role service_role;
do $$
declare
  owner_id uuid := '11111111-1111-4111-8111-111111111111';
  world_id uuid := '22222222-2222-4222-8222-222222222222';
  other_id uuid := '33333333-3333-4333-8333-333333333333';
  input jsonb := jsonb_build_object('owner', owner_id,'projectId', world_id,'entryId','entry','name','Entry','snapshot','source');
  started jsonb;
  retry jsonb;
  result jsonb;
  job_id uuid;
  attempt bigint;
  second_attempt bigint;
  ledger text;
begin
  started := public.calibre_spark_review_queue('start','lore',input);
  if started->>'ok' is distinct from 'true' then raise exception 'Start failed'; end if;
  job_id := (started->'job'->>'id')::uuid;
  attempt := (started->'job'->>'started_at')::bigint;
  if public.calibre_spark_review_queue('start','lore',input)->>'ok' is distinct from 'false' then raise exception 'Duplicate accepted'; end if;
  if public.calibre_spark_review_queue('list','lore',input || jsonb_build_object('owner',other_id)) <> '[]'::jsonb
     or public.calibre_spark_review_queue('list','lore',input || jsonb_build_object('projectId',other_id)) <> '[]'::jsonb
     or public.calibre_spark_review_queue('list','character',input) <> '[]'::jsonb then raise exception 'Scope leak'; end if;
  result := public.calibre_spark_review_queue('reserve','lore',jsonb_build_object('owner',owner_id,'id',job_id,'attemptAt',attempt,'mode','thinking'));
  if result->>'status' is distinct from 'reserved' then raise exception 'Reserve failed'; end if;
  if public.calibre_spark_review_queue('reserve','lore',jsonb_build_object('owner',owner_id,'id',job_id,'attemptAt',attempt,'mode','thinking'))->>'status' is distinct from 'stale' then raise exception 'Duplicate reservation'; end if;
  perform public.calibre_spark_review_queue('finish','lore',jsonb_build_object('id',job_id,'attemptAt',attempt,'ok',true,'review',jsonb_build_object('summary','first')));
  retry := public.calibre_spark_review_queue('retry','lore',input || jsonb_build_object('id',job_id,'expectedAt',attempt));
  if retry->>'ok' is distinct from 'true' then raise exception 'Retry not accepted'; end if;
  second_attempt := (retry->'job'->>'started_at')::bigint;
  if second_attempt <= attempt then raise exception 'Attempt not advanced'; end if;
  if public.calibre_spark_review_queue('reserve','lore',jsonb_build_object('owner',owner_id,'id',job_id,'attemptAt',attempt,'mode','lite'))->>'status' is distinct from 'stale' then raise exception 'Old attempt reserved'; end if;
  result := public.calibre_spark_review_queue('reserve','lore',jsonb_build_object('owner',owner_id,'id',job_id,'attemptAt',second_attempt,'mode','lite'));
  if result->>'status' is distinct from 'reserved' then raise exception 'Retry charge failed'; end if;
  ledger := result->>'ledger';
  perform public.calibre_spark_review_queue('finish','lore',jsonb_build_object('id',job_id,'attemptAt',attempt,'ok',true,'review',jsonb_build_object('summary','stale')));
  perform public.calibre_spark_review_queue('finish','lore',jsonb_build_object('id',job_id,'attemptAt',second_attempt,'ok',false,'error','provider failed'));
  result := public.calibre_spark_review_queue('list','lore',input)->0;
  if result->>'status' is distinct from 'ready' or result->'result'->>'summary' is distinct from 'first' then raise exception 'Earlier draft lost'; end if;
  if public.calibre_spark_review_queue('refunds','lore',input)->0->>'ledger' is distinct from ledger then raise exception 'Refund not recoverable'; end if;
  if public.calibre_spark_review_queue('clear','lore',input || jsonb_build_object('id',job_id)) <> 'false'::jsonb then raise exception 'Removed unsettled charge'; end if;
  perform public.calibre_spark_review_queue('settle','lore',jsonb_build_object('id',job_id,'ledger',ledger));
  if public.calibre_spark_review_queue('clear','lore',input || jsonb_build_object('id',job_id)) <> 'true'::jsonb then raise exception 'Discard failed'; end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.fixture_coin_spends) <> 2 then raise exception 'Unexpected duplicate spend'; end if;
  if (select count(distinct ref) from public.fixture_coin_spends) <> 2 then raise exception 'Attempt reference not unique'; end if;
end $$;

-- Private payloads can be loaded only for the active, authorised attempt.
insert into public.project_members(project_id,user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','editor');
insert into public.lore_entries(id,project_id) values
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set role service_role;
do $$
declare
  uid uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  pid uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  eid uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  other_id uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  started jsonb;
  ref jsonb;
  payload jsonb := '{"version":1,"private":"synthetic fixture"}'::jsonb;
  listed jsonb;
begin
  started := public.calibre_spark_review_queue('start','lore',jsonb_build_object('owner',uid,'projectId',pid,'entryId',eid,'name','Private','snapshot','fixture','payload',payload));
  if started->>'ok' is distinct from 'true' or (started->'job') ? 'payload' then raise exception 'Start leaked payload'; end if;
  ref := jsonb_build_object('owner',uid,'projectId',pid,'id',started->'job'->>'id','attemptAt',started->'job'->>'started_at');
  if public.calibre_spark_review_queue('load','lore',ref)->'payload' is distinct from payload then raise exception 'Payload not durable'; end if;
  listed := public.calibre_spark_review_queue('list','lore',ref);
  if (listed->0) ? 'payload' then raise exception 'List leaked payload'; end if;
  if public.calibre_spark_review_queue('load','lore',ref || jsonb_build_object('owner',other_id))->>'status' is distinct from 'stale' then raise exception 'Wrong owner received payload'; end if;
  if public.calibre_spark_review_queue('load','lore',ref || jsonb_build_object('projectId',other_id))->>'status' is distinct from 'stale' then raise exception 'Wrong world received payload'; end if;
  perform public.calibre_spark_review_queue('finish','lore',ref || jsonb_build_object('ok',false,'error','test complete'));
  if public.calibre_spark_review_queue('load','lore',ref)->>'status' is distinct from 'stale' then raise exception 'Terminal payload accessible'; end if;
end $$;
reset role;
