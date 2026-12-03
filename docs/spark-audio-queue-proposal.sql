-- REVIEW PROPOSAL: do not apply until isolated SQL and Storage tests pass.
-- Dedicated private spark-audio-results bucket, service-role only, 1500000 bytes, audio/mpeg.
create table public.calibre_spark_audio_jobs (
 id uuid primary key, owner uuid not null, project_id uuid not null, chapter_id uuid not null,
 created_at timestamptz not null default clock_timestamp(), attempt uuid not null default gen_random_uuid(),
 status text not null check(status in ('queued','running','ready','failed','expired')),
 label text not null, payload jsonb, ledger uuid, error text, result_removed boolean not null default false
);
create index calibre_spark_audio_owner on public.calibre_spark_audio_jobs(owner,created_at desc);
alter table public.calibre_spark_audio_jobs enable row level security;
revoke all on public.calibre_spark_audio_jobs from public,anon,authenticated;
grant select,insert,update,delete on public.calibre_spark_audio_jobs to service_role;
create function public.calibre_spark_audio_queue(operation text,args jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 uid uuid := (args->>'owner')::uuid;
 pid uuid := (args->>'projectId')::uuid;
 cid uuid := (args->>'chapterId')::uuid;
 jid uuid := (args->>'id')::uuid;
 token uuid := (args->>'attempt')::uuid;
 ts timestamptz := clock_timestamp();
 job public.calibre_spark_audio_jobs%rowtype;
 allowed boolean;
 charge uuid;
 path text;
 mode text := args->>'mode';
 n integer;
begin
 if uid is null then raise exception 'Missing audio owner'; end if;
 if operation in ('start','list','refunds','cleanup') then
  perform pg_advisory_xact_lock(hashtextextended('spark-audio:'||uid::text,0));
  update public.calibre_spark_audio_jobs set status='failed',payload=null,error='Audio generation was interrupted.'
   where owner=uid and status in ('queued','running') and created_at<ts-interval '5 minutes';
  update public.calibre_spark_audio_jobs set status='expired' where owner=uid and status in ('ready','failed') and ledger is null and created_at<ts-interval '7 days';
  delete from public.calibre_spark_audio_jobs where owner=uid and status='expired' and result_removed and ledger is null;
 end if;
 if operation in ('start','load','reserve','complete','preview') then
  allowed := exists(select 1 from public.project_members where user_id=uid and project_id=pid and role in ('owner','editor'))
   and exists(select 1 from public.chapters where id=cid and project_id=pid);
  if not allowed then return jsonb_build_object('status','denied'); end if;
 end if;
 if jid is not null then
  select * into job from public.calibre_spark_audio_jobs where id=jid and owner=uid and project_id=pid and chapter_id=cid for update;
  if found then path:=uid::text||'/'||jid::text||'/'||job.attempt::text||'.mp3'; end if;
 end if;
 case operation
 when 'start' then
  if jid is null or pid is null or cid is null or jsonb_typeof(args->'payload') is distinct from 'object' or octet_length((args->'payload')::text)>8192 then raise exception 'Invalid audio job'; end if;
  if job.id is not null then return jsonb_build_object('status','existing','id',job.id,'attempt',job.attempt); end if;
  if (select count(*) from public.calibre_spark_audio_jobs where owner=uid and status in ('queued','running'))>=3 then return jsonb_build_object('status','busy'); end if;
  if (select count(*) from public.calibre_spark_audio_jobs where owner=uid)>=24 then return jsonb_build_object('status','full'); end if;
  insert into public.calibre_spark_audio_jobs(id,owner,project_id,chapter_id,status,label,payload)
   values(jid,uid,pid,cid,'queued',left(coalesce(args->>'label','Narration'),100),args->'payload') on conflict(id) do nothing returning * into job;
  if not found then return jsonb_build_object('status','conflict'); end if;
  return jsonb_build_object('status','created','id',job.id,'attempt',job.attempt);
 when 'load' then
  if job.id is null or token is distinct from job.attempt or job.status not in ('queued','running') or job.created_at<ts-interval '5 minutes' then return jsonb_build_object('status','stale'); end if;
  return jsonb_build_object('status','ready','payload',job.payload,'path',path);
 when 'reserve' then
  if job.id is null or token is distinct from job.attempt or job.status<>'queued' or job.ledger is not null or job.created_at<ts-interval '5 minutes' then return jsonb_build_object('status','stale'); end if;
  if mode is null or mode not in ('lite','thinking') then raise exception 'Invalid billing mode'; end if;
  if not public.check_rate_limit(uid,'write',case when public.user_tier(uid)>=3 then 120 else 60 end,3600) then return jsonb_build_object('status','limited'); end if;
  charge:=public.spend_coins(uid,case when mode='thinking' then 'text_thinking' else 'write' end,'spark-audio:'||jid::text||':'||token::text);
  if charge is null then return jsonb_build_object('status','insufficient'); end if;
  update public.calibre_spark_audio_jobs set ledger=charge,status='running' where id=jid;
  return jsonb_build_object('status','reserved');
 when 'complete' then
  if job.id is null or token is distinct from job.attempt then return 'false'::jsonb; end if;
  if job.status='ready' then return 'true'::jsonb; end if;
  if job.status<>'running' or job.ledger is null or job.created_at<ts-interval '5 minutes' then return 'false'::jsonb; end if;
  update public.calibre_spark_audio_jobs set status='ready',payload=null,ledger=null,error=null where id=jid;
  return 'true'::jsonb;
 when 'fail' then
  -- Only an exact attempt may fail; an unclaimed worker may fail queued jobs only.
  update public.calibre_spark_audio_jobs set status='failed',payload=null,error=left(coalesce(args->>'error','Audio generation failed.'),300)
   where id=jid and owner=uid and project_id=pid and chapter_id=cid and attempt=token and
    (status='queued' or (status='running' and coalesce((args->>'claimed')::boolean,false)));
  return 'null'::jsonb;
 when 'list' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'chapterId',j.chapter_id,'label',j.label,'status',j.status,'createdAt',j.created_at,'error',j.error) order by j.created_at desc),'[]'::jsonb)
   from public.calibre_spark_audio_jobs j where owner=uid and project_id=pid and status<>'expired'
   and exists(select 1 from public.project_members m where m.user_id=uid and m.project_id=pid and m.role in ('owner','editor'))
   and exists(select 1 from public.chapters c where c.id=j.chapter_id and c.project_id=pid));
 when 'preview' then
  if job.id is null or job.status<>'ready' or job.result_removed or job.created_at<ts-interval '7 days' then return 'null'::jsonb; end if;
  return jsonb_build_object('path',path);
 when 'refunds' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'ledger',ledger)),'[]'::jsonb) from public.calibre_spark_audio_jobs where owner=uid and status='failed' and ledger is not null);
 when 'settle' then
  update public.calibre_spark_audio_jobs set ledger=null where owner=uid and id=jid and status='failed' and ledger=(args->>'ledger')::uuid;
  return 'null'::jsonb;
 when 'cleanup' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',owner::text||'/'||id::text||'/'||attempt::text||'.mp3')),'[]'::jsonb)
   from public.calibre_spark_audio_jobs where owner=uid and status in ('failed','expired') and not result_removed and created_at<ts-interval '15 minutes');
 when 'cleaned' then
  update public.calibre_spark_audio_jobs set result_removed=true where owner=uid and id=jid and status in ('failed','expired') and owner::text||'/'||id::text||'/'||attempt::text||'.mp3'=args->>'path';
  return 'null'::jsonb;
 else raise exception 'Unknown audio queue operation';
 end case;
end $$;
revoke all on function public.calibre_spark_audio_queue(text,jsonb) from public,anon,authenticated;
grant execute on function public.calibre_spark_audio_queue(text,jsonb) to service_role;
