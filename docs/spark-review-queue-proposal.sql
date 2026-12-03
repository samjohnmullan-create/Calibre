-- REVIEW PROPOSAL ONLY. Do not execute on the production project yet.
-- Intended for an isolated database first, then the authorised schema migration workflow.
-- No browser or authenticated role may use this queue directly. Existing server routes
-- must continue to check the requesting user and world editor permissions.
create table public.calibre_spark_review_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('lore', 'character')),
  owner uuid not null,
  project_id uuid not null,
  entry_id text not null,
  name text not null,
  snapshot text not null,
  started_at bigint not null,
  status text not null check (status in ('running', 'ready', 'failed')),
  result jsonb,
  payload jsonb,
  error text,
  ledger text,
  unique (kind, owner, project_id, entry_id)
);
create index calibre_spark_review_owner on public.calibre_spark_review_jobs(kind, owner, started_at desc);
alter table public.calibre_spark_review_jobs enable row level security;
revoke all on public.calibre_spark_review_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.calibre_spark_review_jobs to service_role;

create function public.calibre_spark_review_queue(operation text, queue_kind text, args jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  ts bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  uid uuid := (args->>'owner')::uuid;
  pid uuid := (args->>'projectId')::uuid;
  jid uuid := (args->>'id')::uuid;
  attempt bigint := (args->>'attemptAt')::bigint;
  old public.calibre_spark_review_jobs%rowtype;
  affected integer;
  count_running integer;
  count_total integer;
  charged_ledger uuid;
  selected_mode text := args->>'mode';
begin
  if queue_kind not in ('lore','character') or queue_kind is null then
    raise exception 'Unknown queue kind';
  end if;
  if operation in ('start','retry','list','refunds','clear') then
    if uid is null then raise exception 'Missing owner'; end if;
    if operation <> 'refunds' and pid is null then raise exception 'Missing project'; end if;
    -- Serialize starts and retries per owner and job kind across function instances.
    perform pg_advisory_xact_lock(hashtextextended(queue_kind || ':' || uid::text, 0));
    update public.calibre_spark_review_jobs
      set status = case when result is null then 'failed' else 'ready' end,
          error = 'This Spark job was interrupted. You can start it again.', payload = null
      where kind=queue_kind and owner=uid and status='running' and started_at < ts-300000;
    delete from public.calibre_spark_review_jobs
      where kind=queue_kind and owner=uid and ledger is null and started_at < ts-604800000;
  end if;

  if operation in ('start','retry') and args ? 'payload' and
     (jsonb_typeof(args->'payload') <> 'object' or octet_length((args->'payload')::text) >
        case when queue_kind='character' then 6000000 else 2000000 end) then
    raise exception 'Invalid durable payload';
  end if;

  case operation
  when 'start' then
    select * into old from public.calibre_spark_review_jobs
      where kind=queue_kind and owner=uid and project_id=pid and entry_id=args->>'entryId';
    if old.status='running' then return jsonb_build_object('ok',false,'error','A draft is already running. Open Spark Activity.'); end if;
    if old.status='ready' then return jsonb_build_object('ok',false,'error','Open or discard the completed draft first.'); end if;
    if old.ledger is not null then return jsonb_build_object('ok',false,'error','The previous draft is still being refunded.'); end if;
    select count(*), count(*) filter (where status='running') into count_total,count_running
      from public.calibre_spark_review_jobs where kind=queue_kind and owner=uid;
    if count_running >= 3 then return jsonb_build_object('ok',false,'error','Three drafts are already running.'); end if;
    if old.id is null and count_total >= 20 then return jsonb_build_object('ok',false,'error','The draft queue is full.'); end if;
    if old.id is not null then delete from public.calibre_spark_review_jobs where id=old.id and ledger is null; end if;
    insert into public.calibre_spark_review_jobs(kind,owner,project_id,entry_id,name,snapshot,started_at,status,payload)
      values(queue_kind,uid,pid,args->>'entryId',args->>'name',args->>'snapshot',ts,'running',args->'payload') returning * into old;
    return jsonb_build_object('ok',true,'job',to_jsonb(old)-'owner'-'ledger'-'kind'-'payload');
  when 'retry' then
    update public.calibre_spark_review_jobs
      set status='running',error=null,started_at=greatest(started_at+1,ts),payload=args->'payload'
      where kind=queue_kind and owner=uid and project_id=pid and id=jid
        and started_at=(args->>'expectedAt')::bigint and status='ready' and result is not null and ledger is null
        and (select count(*) from public.calibre_spark_review_jobs where kind=queue_kind and owner=uid and status='running') < 3
      returning * into old;
    if not found then return jsonb_build_object('ok',false,'error','This draft changed or the queue is busy. Refresh and try again.'); end if;
    return jsonb_build_object('ok',true,'job',to_jsonb(old)-'owner'-'ledger'-'kind'-'payload');
  when 'list' then
    return (select coalesce(jsonb_agg(to_jsonb(j)-'owner'-'ledger'-'kind'-'payload' order by started_at desc),'[]'::jsonb)
      from public.calibre_spark_review_jobs j where kind=queue_kind and owner=uid and project_id=pid);
  when 'clear' then
    delete from public.calibre_spark_review_jobs where kind=queue_kind and owner=uid and project_id=pid and id=jid and status<>'running' and ledger is null;
    get diagnostics affected=row_count;
    return to_jsonb(affected=1);
  when 'load' then
    if uid is null or pid is null or jid is null or attempt is null then
      raise exception 'Invalid durable review reference';
    end if;
    select * into old from public.calibre_spark_review_jobs
      where kind=queue_kind and owner=uid and project_id=pid and id=jid and started_at=attempt
        and status='running' and started_at >= ts-300000;
    if not found then return jsonb_build_object('status','stale'); end if;
    if not exists (select 1 from public.project_members m where m.project_id=pid and m.user_id=uid and m.role in ('owner','editor')) then
      return jsonb_build_object('status','denied');
    end if;
    if old.payload is null then return jsonb_build_object('status','missing'); end if;
    if queue_kind='lore' and not exists
        (select 1 from public.lore_entries e where e.project_id=pid and e.id::text=old.entry_id) then
      return jsonb_build_object('status','denied');
    end if;
    if queue_kind='character' and (
      (old.entry_id='' and old.payload->'data'->>'mode' is distinct from 'create') or
      (old.entry_id<>'' and not exists (select 1 from public.lore_entries e
        where e.project_id=pid and e.id::text=old.entry_id and e.type in ('character','ruler')
          and e.updated_at = (old.payload->>'updatedAt')::timestamptz))
    ) then return jsonb_build_object('status','denied'); end if;
    return jsonb_build_object('status','ready','payload',old.payload);
  when 'reserve' then
    if uid is null or jid is null or attempt is null or selected_mode is null or selected_mode not in ('lite','thinking') then
      raise exception 'Invalid Spark charge reservation';
    end if;
    -- Lock the exact attempt and record the ledger in the same transaction as the spend.
    select * into old from public.calibre_spark_review_jobs
      where kind=queue_kind and owner=uid and id=jid and started_at=attempt and status='running'
      for update;
    if not found or old.ledger is not null then
      return jsonb_build_object('status','stale');
    end if;
    if not public.check_rate_limit(uid, 'write', case when public.user_tier(uid)>=3 then 120 else 60 end, 3600) then
      return jsonb_build_object('status','limited');
    end if;
    charged_ledger := public.spend_coins(uid, case when selected_mode='thinking' then 'text_thinking' else 'write' end,
      'spark-review:' || jid::text || ':' || attempt::text);
    if charged_ledger is null then return jsonb_build_object('status','insufficient'); end if;
    update public.calibre_spark_review_jobs set ledger=charged_ledger::text
      where id=jid and kind=queue_kind and started_at=attempt and status='running';
    if not found then raise exception 'Could not record Spark charge'; end if;
    return jsonb_build_object('status','reserved','ledger',charged_ledger::text);
  when 'charge' then
    update public.calibre_spark_review_jobs set ledger=args->>'ledger'
      where kind=queue_kind and id=jid and status='running' and ledger is null and (attempt is null or started_at=attempt);
    get diagnostics affected=row_count;
    return to_jsonb(affected=1);
  when 'finish' then
    update public.calibre_spark_review_jobs
      set status=case when (args->>'ok')::boolean or result is not null then 'ready' else 'failed' end,
          result=case when (args->>'ok')::boolean then args->'review' else result end,
          error=case when (args->>'ok')::boolean then null else args->>'error' end,
          payload=null,
          ledger=case when (args->>'ok')::boolean then null else ledger end
      where kind=queue_kind and id=jid and status='running' and (attempt is null or started_at=attempt);
    return 'null'::jsonb;
  when 'refunds' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'ledger',ledger)),'[]'::jsonb)
      from public.calibre_spark_review_jobs where kind=queue_kind and owner=uid and status<>'running' and ledger is not null);
  when 'settle' then
    update public.calibre_spark_review_jobs set ledger=null
      where kind=queue_kind and id=jid and status<>'running' and ledger=args->>'ledger';
    return 'null'::jsonb;
  else raise exception 'Unknown queue operation';
  end case;
end;
$$;
revoke all on function public.calibre_spark_review_queue(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.calibre_spark_review_queue(text,text,jsonb) to service_role;
