-- Additive full-world queue upgrade. Install after isolated contract tests.
alter table public.calibre_spark_atlas_jobs
 add column full_world boolean not null default false,
 add column phase text not null default 'rendering' check(phase in ('planning','rendering')),
 add column planning_ledger uuid;
create or replace function public.calibre_spark_atlas_queue(operation text, args jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  uid uuid := (args->>'userId')::uuid;
  pid uuid := (args->>'projectId')::uuid;
  jid uuid := (args->>'id')::uuid;
  attempt timestamptz := (args->>'createdAt')::timestamptz;
  ts timestamptz := clock_timestamp();
  prefix text;
  row public.calibre_spark_atlas_jobs%rowtype;
  summary jsonb;
  affected integer;
  allowed boolean;
  charged uuid;
begin
  if uid is null then raise exception 'Missing Atlas map job owner'; end if;
  if operation in ('start','list','refunds','cleanup') then
    perform pg_advisory_xact_lock(hashtextextended('spark-atlas:' || uid::text,0));
    update public.calibre_spark_atlas_jobs
      set status='failed',error='Atlas map generation was interrupted. You can queue a new draft.'
      where user_id=uid and status='running' and created_at < ts-interval '15 minutes';
    update public.calibre_spark_atlas_jobs set status='expired'
      where user_id=uid and status in ('completed','failed') and ledger is null and planning_ledger is null and created_at < ts-interval '7 days';
    delete from public.calibre_spark_atlas_jobs
      where user_id=uid and status='expired' and ledger is null and planning_ledger is null and input_removed and result_removed
        and created_at < ts-interval '7 days';
  end if;
  if operation in ('start','existing','load','reserve','reserve_plan','planned','complete','preview','list') then
    allowed := exists(select 1 from public.project_members m where m.user_id=uid and m.project_id=pid and m.role in ('owner','editor'));
    if not allowed then
      if operation='list' then return '[]'::jsonb; end if;
      if operation='start' then return jsonb_build_object('error','Artwork access is unavailable.'); end if;
      if operation in ('load','reserve','reserve_plan') then return jsonb_build_object('status','denied'); end if;
      if operation in ('complete','planned') then return 'false'::jsonb; end if;
      return 'null'::jsonb;
    end if;
    select * into row from public.calibre_spark_atlas_jobs j where j.id=jid and j.user_id=uid and j.project_id=pid;
    if row.id is not null then
      summary := jsonb_build_object('id',row.id,'createdAt',row.created_at,'status',row.status,'error',row.error,'name',row.meta->>'label','phase',row.phase);
    end if;
  end if;

  case operation
  when 'existing' then return coalesce(summary,'null'::jsonb);
  when 'start' then
    if jid is null or pid is null then raise exception 'Invalid Atlas map job'; end if;
    if summary is not null then return jsonb_build_object('job',summary,'start',false); end if;
    if jsonb_typeof(args->'meta') is distinct from 'object' or octet_length((args->'meta')::text)>180000
      or args->'meta'->>'label' is null or length(args->'meta'->>'label') not between 1 and 120
      or args->>'mode' is null or args->>'mode' not in ('lite','thinking')
      or jsonb_typeof(args->'hd') is distinct from 'boolean'
      or (args ? 'fullWorld' and jsonb_typeof(args->'fullWorld') is distinct from 'boolean') then
      raise exception 'Invalid Atlas map metadata';
    end if;
    if coalesce((args->>'fullWorld')::boolean,false) and args->'meta' ? 'plan' then raise exception 'Full-world request must start without a plan'; end if;
    if exists(select 1 from public.calibre_spark_atlas_jobs where user_id=uid and project_id=pid and status='running') then
      return jsonb_build_object('error','A map artwork job is already running for this world.');
    end if;
    if (select count(*) from public.calibre_spark_atlas_jobs where user_id=uid and status='running') >= 3 then
      return jsonb_build_object('error','Three Atlas map jobs are already running.');
    end if;
    if (select count(*) from public.calibre_spark_atlas_jobs where user_id=uid and status<>'expired') >= 12 then
      update public.calibre_spark_atlas_jobs set status='expired' where id=(
        select id from public.calibre_spark_atlas_jobs where user_id=uid and status in ('completed','failed') and ledger is null and planning_ledger is null order by created_at limit 1
      );
      if not found then return jsonb_build_object('error','The Atlas map queue is temporarily full.'); end if;
    end if;
    -- Each attempt receives its own immutable storage prefix, even if a client ID is reused after retention.
    prefix := uid::text || '/' || jid::text || '/' || gen_random_uuid()::text;
    insert into public.calibre_spark_atlas_jobs(id,user_id,project_id,created_at,status,meta,mode,hd,input_path,result_path,full_world,phase)
      values(jid,uid,pid,ts,'running',args->'meta',args->>'mode',(args->>'hd')::boolean,prefix||'/request.json',prefix||'/result',coalesce((args->>'fullWorld')::boolean,false),case when coalesce((args->>'fullWorld')::boolean,false) then 'planning' else 'rendering' end)
      on conflict(id) do nothing returning * into row;
    if not found then return jsonb_build_object('error','This Atlas map request ID is unavailable.'); end if;
    return jsonb_build_object('start',true,'job',jsonb_build_object('id',row.id,'createdAt',row.created_at,'status',row.status,'error',row.error,'name',row.meta->>'label','phase',row.phase),'inputPath',row.input_path);
  when 'list' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'createdAt',j.created_at,'status',j.status,'error',j.error,'name',j.meta->>'label','phase',j.phase) order by j.created_at desc),'[]'::jsonb)
      from public.calibre_spark_atlas_jobs j where user_id=uid and project_id=pid and status<>'expired');
  when 'load' then
    if row.id is null or row.status<>'running' or attempt is null or row.created_at<>attempt or row.created_at<ts-interval '15 minutes' then return jsonb_build_object('status','stale'); end if;
    return jsonb_build_object('status','ready','inputPath',row.input_path,'resultPath',row.result_path,'fullWorld',row.full_world,'phase',row.phase,'mode',row.mode) || case when row.full_world then jsonb_build_object('meta',row.meta) else '{}'::jsonb end;
  when 'reserve_plan' then
    select * into row from public.calibre_spark_atlas_jobs where id=jid and user_id=uid and project_id=pid
      and created_at=attempt and status='running' and created_at>=ts-interval '15 minutes' and full_world and phase='planning' for update;
    if not found or row.planning_ledger is not null or row.ledger is not null then return jsonb_build_object('status','stale'); end if;
    if row.hd and public.user_tier(uid)<1 then return jsonb_build_object('status','denied'); end if;
    if not public.check_rate_limit(uid,'write',case when public.user_tier(uid)>=3 then 120 else 60 end,3600) then return jsonb_build_object('status','limited'); end if;
    charged := public.spend_coins(uid,case when row.mode='thinking' then 'text_thinking' else 'write' end,'spark-atlas-plan:'||jid::text||':'||row.created_at::text);
    if charged is null then return jsonb_build_object('status','insufficient'); end if;
    update public.calibre_spark_atlas_jobs set planning_ledger=charged where id=jid;
    return jsonb_build_object('status','reserved');
  when 'planned' then
    if jsonb_typeof(args->'meta') is distinct from 'object' or jsonb_typeof(args->'meta'->'plan') is distinct from 'object'
      or octet_length((args->'meta')::text)>180000 then raise exception 'Invalid completed world plan'; end if;
    update public.calibre_spark_atlas_jobs set meta=args->'meta',phase='rendering'
      where id=jid and user_id=uid and project_id=pid and created_at=attempt and status='running' and full_world and phase='planning'
        and created_at>=ts-interval '15 minutes' and planning_ledger is not null and ledger is null
        and meta=((args->'meta')-'plan'::text);
    get diagnostics affected=row_count;
    return to_jsonb(affected=1);
  when 'reserve' then
    -- The row lock and existing billing RPC run in one transaction. A replay cannot call the provider twice.
    select * into row from public.calibre_spark_atlas_jobs where id=jid and user_id=uid and project_id=pid
      and created_at=attempt and status='running' and created_at>=ts-interval '15 minutes' for update;
    if not found or row.ledger is not null or row.phase<>'rendering' or (row.full_world and row.planning_ledger is null) then return jsonb_build_object('status','stale'); end if;
    if row.hd and public.user_tier(uid)<1 then return jsonb_build_object('status','denied'); end if;
    if not public.check_rate_limit(uid,case when row.hd then 'map_hd' else 'map' end,
      (case when row.hd then 5 else 10 end)*(case when public.user_tier(uid)>=3 then 2 else 1 end),3600) then return jsonb_build_object('status','limited'); end if;
    charged := public.spend_coins(uid,case when row.hd and row.mode='lite' then 'map_hd_lite' when row.hd then 'map_hd' when row.mode='lite' then 'map_lite' else 'map' end,'spark-atlas:'||jid::text||':'||row.created_at::text);
    if charged is null then return jsonb_build_object('status','insufficient'); end if;
    update public.calibre_spark_atlas_jobs set ledger=charged where id=jid;
    return jsonb_build_object('status','reserved');
  when 'complete' then
    if args->>'mime' is null or args->>'mime' not in ('image/png','image/jpeg','image/webp') then raise exception 'Invalid result format'; end if;
    if row.status='completed' and row.created_at=attempt then return 'true'::jsonb; end if;
    update public.calibre_spark_atlas_jobs set status='completed',mime=args->>'mime',ledger=null,planning_ledger=null,error=null
      where id=jid and user_id=uid and project_id=pid and created_at=attempt and status='running' and phase='rendering' and ledger is not null and (not full_world or planning_ledger is not null);
    get diagnostics affected=row_count;
    return to_jsonb(affected=1);
  when 'fail' then
    update public.calibre_spark_atlas_jobs set status='failed',error=left(coalesce(args->>'error','Atlas map generation failed.'),500)
      where id=jid and user_id=uid and project_id=pid and created_at=attempt and status='running';
    return 'null'::jsonb;
  when 'preview' then
    if row.id is null or row.status<>'completed' or row.created_at < ts-interval '7 days' or row.result_removed then return 'null'::jsonb; end if;
    return jsonb_build_object('path',row.result_path,'mime',row.mime,'meta',row.meta);
  when 'refunds' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'ledger',r.ledger)),'[]'::jsonb) from (
      select id,ledger from public.calibre_spark_atlas_jobs where user_id=uid and status='failed' and ledger is not null
      union all
      select id,planning_ledger as ledger from public.calibre_spark_atlas_jobs where user_id=uid and status='failed' and planning_ledger is not null
    ) r);
  when 'settle' then
    update public.calibre_spark_atlas_jobs set ledger=case when ledger=(args->>'ledger')::uuid then null else ledger end,planning_ledger=case when planning_ledger=(args->>'ledger')::uuid then null else planning_ledger end
      where user_id=uid and id=jid and status='failed' and (ledger=(args->>'ledger')::uuid or planning_ledger=(args->>'ledger')::uuid);
    return 'null'::jsonb;
  when 'cleanup' then
    -- Failed/interrupted attempts get a grace period so a delayed upload cannot recreate a deleted input.
    -- Keep completed results for seven days or until the existing 12-result quota evicts them.
    return (select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) from (
      select id, input_path as path, 'input' as kind from public.calibre_spark_atlas_jobs
       where user_id=uid and not input_removed and (status='completed' or (status in ('failed','expired') and created_at<ts-interval '15 minutes'))
      union all
      select id, result_path as path, 'result' as kind from public.calibre_spark_atlas_jobs
       where user_id=uid and not result_removed and status in ('failed','expired') and created_at<ts-interval '15 minutes'
      limit 40
    ) c);
  when 'cleaned' then
    if args->>'kind'='input' then
      update public.calibre_spark_atlas_jobs set input_removed=true where user_id=uid and id=jid and input_path=args->>'path' and status<>'running';
    elsif args->>'kind'='result' then
      update public.calibre_spark_atlas_jobs set result_removed=true where user_id=uid and id=jid and result_path=args->>'path' and status in ('failed','expired');
    end if;
    return 'null'::jsonb;
  else raise exception 'Unknown Atlas map queue operation';
  end case;
end $$;
revoke all on function public.calibre_spark_atlas_queue(text,jsonb) from public,anon,authenticated;
grant execute on function public.calibre_spark_atlas_queue(text,jsonb) to service_role;
