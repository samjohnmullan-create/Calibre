-- REVIEW PROPOSAL ONLY. Install via the authorised schema workflow after isolated tests.
-- Provision the private calibre-spark-tencent bucket separately using Supabase Storage.
create table public.calibre_spark_tencent_jobs (
  id uuid primary key,
  user_id uuid not null,
  project_id uuid not null,
  entry_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  status text not null check(status in ('running','completed','failed','expired')),
  sheet jsonb,
  error text,
  ledger uuid,
  mime text,
  input_path text not null,
  result_path text not null,
  input_removed boolean not null default false,
  result_removed boolean not null default false
);
create index calibre_spark_tencent_owner on public.calibre_spark_tencent_jobs(user_id,created_at desc);
create unique index calibre_spark_tencent_active on public.calibre_spark_tencent_jobs(user_id,project_id,entry_id) where status='running';
alter table public.calibre_spark_tencent_jobs enable row level security;
revoke all on public.calibre_spark_tencent_jobs from public, anon, authenticated;
grant select,insert,update,delete on public.calibre_spark_tencent_jobs to service_role;

create function public.calibre_spark_tencent_queue(operation text, args jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  uid uuid := (args->>'userId')::uuid;
  pid uuid := (args->>'projectId')::uuid;
  eid uuid := (args->>'entryId')::uuid;
  jid uuid := (args->>'id')::uuid;
  attempt timestamptz := (args->>'createdAt')::timestamptz;
  ts timestamptz := clock_timestamp();
  prefix text;
  row public.calibre_spark_tencent_jobs%rowtype;
  summary jsonb;
  affected integer;
  allowed boolean;
  charged uuid;
begin
  if uid is null then raise exception 'Missing Tencent job owner'; end if;
  if operation in ('start','list','refunds','cleanup') then
    perform pg_advisory_xact_lock(hashtextextended('spark-tencent:' || uid::text,0));
    update public.calibre_spark_tencent_jobs
      set status='failed',error='Tencent generation was interrupted. You can queue a new draft.'
      where user_id=uid and status='running' and created_at < ts-interval '5 minutes';
    update public.calibre_spark_tencent_jobs set status='expired'
      where user_id=uid and status in ('completed','failed') and ledger is null and created_at < ts-interval '7 days';
    delete from public.calibre_spark_tencent_jobs
      where user_id=uid and status='expired' and ledger is null and input_removed and result_removed
        and created_at < ts-interval '7 days';
  end if;
  if operation in ('start','existing','load','reserve','complete','preview') then
    allowed := exists(select 1 from public.user_roles r where r.user_id=uid and r.role='admin')
      and exists(select 1 from public.project_members m where m.user_id=uid and m.project_id=pid and m.role in ('owner','editor'))
      and exists(select 1 from public.lore_entries e where e.id=eid and e.project_id=pid);
    if not allowed then
      if operation='start' then return jsonb_build_object('error','Artwork access is unavailable.'); end if;
      if operation in ('load','reserve') then return jsonb_build_object('status','denied'); end if;
      if operation='complete' then return 'false'::jsonb; end if;
      return 'null'::jsonb;
    end if;
    select * into row from public.calibre_spark_tencent_jobs j where j.id=jid and j.user_id=uid and j.project_id=pid and j.entry_id=eid;
    if row.id is not null then
      summary := jsonb_build_object('id',row.id,'entryId',row.entry_id,'createdAt',row.created_at,'status',row.status,'error',row.error,'sheet',row.sheet);
    end if;
  end if;

  case operation
  when 'existing' then return coalesce(summary,'null'::jsonb);
  when 'start' then
    if jid is null or pid is null or eid is null then raise exception 'Invalid Tencent job'; end if;
    if summary is not null then return jsonb_build_object('job',summary,'start',false); end if;
    if args ? 'sheet' and (jsonb_typeof(args->'sheet') <> 'object' or octet_length((args->'sheet')::text)>100000) then
      raise exception 'Invalid reference sheet';
    end if;
    if exists(select 1 from public.calibre_spark_tencent_jobs where user_id=uid and project_id=pid and entry_id=eid and status='running') then
      return jsonb_build_object('error','A Tencent job is already running for this entry.');
    end if;
    if (select count(*) from public.calibre_spark_tencent_jobs where user_id=uid and status='running') >= 3 then
      return jsonb_build_object('error','Three Tencent jobs are already running.');
    end if;
    if (select count(*) from public.calibre_spark_tencent_jobs where user_id=uid and status<>'expired') >= 12 then
      update public.calibre_spark_tencent_jobs set status='expired' where id=(
        select id from public.calibre_spark_tencent_jobs where user_id=uid and status in ('completed','failed') and ledger is null order by created_at limit 1
      );
      if not found then return jsonb_build_object('error','The Tencent queue is temporarily full.'); end if;
    end if;
    -- Each attempt receives its own immutable storage prefix, even if a client ID is reused after retention.
    prefix := uid::text || '/' || jid::text || '/' || gen_random_uuid()::text;
    insert into public.calibre_spark_tencent_jobs(id,user_id,project_id,entry_id,created_at,status,sheet,input_path,result_path)
      values(jid,uid,pid,eid,ts,'running',args->'sheet',prefix||'/request.json',prefix||'/result')
      on conflict(id) do nothing returning * into row;
    if not found then return jsonb_build_object('error','This Tencent request ID is unavailable.'); end if;
    return jsonb_build_object('start',true,'job',jsonb_build_object('id',row.id,'entryId',row.entry_id,'createdAt',row.created_at,'status',row.status,'error',row.error,'sheet',row.sheet),'inputPath',row.input_path);
  when 'list' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'entryId',j.entry_id,'createdAt',j.created_at,'status',j.status,'error',j.error,'sheet',j.sheet) order by j.created_at desc),'[]'::jsonb)
      from public.calibre_spark_tencent_jobs j where user_id=uid and project_id=pid and (eid is null or entry_id=eid) and status<>'expired');
  when 'load' then
    if row.id is null or row.status<>'running' or attempt is null or row.created_at<>attempt or row.created_at<ts-interval '5 minutes' then return jsonb_build_object('status','stale'); end if;
    return jsonb_build_object('status','ready','inputPath',row.input_path,'resultPath',row.result_path);
  when 'reserve' then
    -- The row lock and existing billing RPC run in one transaction. A replay cannot call the provider twice.
    select * into row from public.calibre_spark_tencent_jobs where id=jid and user_id=uid and project_id=pid and entry_id=eid
      and created_at=attempt and status='running' and created_at>=ts-interval '5 minutes' for update;
    if not found or row.ledger is not null then return jsonb_build_object('status','stale'); end if;
    if not public.check_rate_limit(uid,'cover',case when public.user_tier(uid)>=3 then 40 else 20 end,3600) then return jsonb_build_object('status','limited'); end if;
    charged := public.spend_coins(uid,'image','spark-tencent:'||jid::text||':'||row.created_at::text);
    if charged is null then return jsonb_build_object('status','insufficient'); end if;
    update public.calibre_spark_tencent_jobs set ledger=charged where id=jid;
    return jsonb_build_object('status','reserved');
  when 'complete' then
    if args->>'mime' is null or args->>'mime' not in ('image/png','image/jpeg','image/webp') then raise exception 'Invalid result format'; end if;
    if row.status='completed' and row.created_at=attempt then return 'true'::jsonb; end if;
    update public.calibre_spark_tencent_jobs set status='completed',mime=args->>'mime',ledger=null,error=null
      where id=jid and user_id=uid and project_id=pid and entry_id=eid and created_at=attempt and status='running' and ledger is not null;
    get diagnostics affected=row_count;
    return to_jsonb(affected=1);
  when 'fail' then
    update public.calibre_spark_tencent_jobs set status='failed',error=left(coalesce(args->>'error','Tencent generation failed.'),500)
      where id=jid and user_id=uid and project_id=pid and entry_id=eid and created_at=attempt and status='running';
    return 'null'::jsonb;
  when 'preview' then
    if row.id is null or row.status<>'completed' or row.created_at < ts-interval '7 days' or row.result_removed then return 'null'::jsonb; end if;
    return jsonb_build_object('path',row.result_path,'mime',row.mime);
  when 'refunds' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'ledger',ledger)),'[]'::jsonb)
      from public.calibre_spark_tencent_jobs where user_id=uid and status='failed' and ledger is not null);
  when 'settle' then
    update public.calibre_spark_tencent_jobs set ledger=null where user_id=uid and id=jid and status='failed' and ledger=(args->>'ledger')::uuid;
    return 'null'::jsonb;
  when 'cleanup' then
    -- Failed/interrupted attempts get a grace period so a delayed upload cannot recreate a deleted input.
    -- Keep completed results for seven days or until the existing 12-result quota evicts them.
    return (select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) from (
      select id, input_path as path, 'input' as kind from public.calibre_spark_tencent_jobs
       where user_id=uid and not input_removed and (status='completed' or (status in ('failed','expired') and created_at<ts-interval '15 minutes'))
      union all
      select id, result_path as path, 'result' as kind from public.calibre_spark_tencent_jobs
       where user_id=uid and not result_removed and status in ('failed','expired') and created_at<ts-interval '15 minutes'
      limit 40
    ) c);
  when 'cleaned' then
    if args->>'kind'='input' then
      update public.calibre_spark_tencent_jobs set input_removed=true where user_id=uid and id=jid and input_path=args->>'path' and status<>'running';
    elsif args->>'kind'='result' then
      update public.calibre_spark_tencent_jobs set result_removed=true where user_id=uid and id=jid and result_path=args->>'path' and status in ('failed','expired');
    end if;
    return 'null'::jsonb;
  else raise exception 'Unknown Tencent queue operation';
  end case;
end $$;
revoke all on function public.calibre_spark_tencent_queue(text,jsonb) from public,anon,authenticated;
grant execute on function public.calibre_spark_tencent_queue(text,jsonb) to service_role;
