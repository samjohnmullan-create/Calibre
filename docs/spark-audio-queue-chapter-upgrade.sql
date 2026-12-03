-- Additive chapter narration upgrade; existing scenes are still limited to 12.
alter table public.calibre_spark_audio_jobs drop constraint calibre_audio_scene_shape;
alter table public.calibre_spark_audio_jobs add constraint calibre_audio_scene_shape check (
 (scene_id is null and scene_position is null and scene_total is null and scene_title is null)
 or (scene_id is not null and scene_position is not null and scene_total is not null and scene_title is not null and scene_position between 1 and scene_total and scene_total between 1 and 60)
);
create or replace function public.calibre_spark_audio_queue(operation text,args jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 uid uuid := (args->>'owner')::uuid;
 pid uuid := (args->>'projectId')::uuid;
 cid uuid := (args->>'chapterId')::uuid;
 eid uuid := (args->>'entryId')::uuid;
 audio_kind text := coalesce(args->>'audioKind','speech');
 jid uuid := (args->>'id')::uuid;
 token uuid := (args->>'attempt')::uuid;
 ts timestamptz := clock_timestamp();
 job public.calibre_spark_audio_jobs%rowtype;
 allowed boolean;
 charge uuid;
 path text;
 mode text := args->>'mode';
 n integer;
 scene uuid := (args->>'sceneId')::uuid;
 item jsonb;
 refs jsonb := '[]'::jsonb;
 started public.calibre_spark_audio_jobs%rowtype;
 scene_title text;
 pos integer := 0;
begin
 if uid is null then raise exception 'Missing audio owner'; end if;
 if operation in ('start','start_scene','list','refunds','cleanup') then
  perform pg_advisory_xact_lock(hashtextextended('spark-audio:'||uid::text,0));
  update public.calibre_spark_audio_jobs set status='failed',payload=null,error='Audio generation was interrupted.'
   where owner=uid and ((status='queued' and created_at<ts - (case when scene_id is null then interval '5 minutes' when scene_total>12 then interval '2 hours' else interval '30 minutes' end)) or (status='running' and coalesce(claimed_at,created_at)<ts-interval '5 minutes'));
  update public.calibre_spark_audio_jobs set status='expired' where owner=uid and status in ('ready','failed') and ledger is null and created_at<ts-interval '7 days';
  delete from public.calibre_spark_audio_jobs where owner=uid and status='expired' and result_removed and ledger is null;
 end if;
 if operation in ('start','start_scene','load','reserve','complete','preview') then
  allowed := exists(select 1 from public.project_members where user_id=uid and project_id=pid and role in ('owner','editor'))
   and ((cid is not null and eid is null and exists(select 1 from public.chapters where id=cid and project_id=pid))
   or (cid is null and eid is not null and exists(select 1 from public.lore_entries where id=eid and project_id=pid and type in ('world','continent','kingdom','region','settlement','landmark','road','territory','biome','fauna','species','flora','civilisation','faction','religion','deity','magic','artefact','event','story','lore','instrument'))));
  if not allowed then return jsonb_build_object('status','denied'); end if;
 end if;
 if jid is not null then
  select * into job from public.calibre_spark_audio_jobs where id=jid and owner=uid and project_id=pid and chapter_id is not distinct from cid and entry_id is not distinct from eid for update;
  if found then path:=uid::text||'/'||jid::text||'/'||job.attempt::text||'.mp3'; end if;
 end if;
 case operation
 when 'start_scene' then
  if scene is null or pid is null or cid is null or eid is not null or jsonb_typeof(args->'parts') is distinct from 'array' then raise exception 'Invalid scene';end if;
  n:=jsonb_array_length(args->'parts');
  if n<1 or n>(case when coalesce((args->>'chapterBatch')::boolean,false) then 60 else 12 end) or octet_length((args->'parts')::text)>491520 then raise exception 'Invalid scene size';end if;
  -- Reused submission ID returns the same immutable manifest. Never dispatch twice.
  if exists(select 1 from public.calibre_spark_audio_jobs where scene_id=scene and owner=uid and project_id=pid and chapter_id is not distinct from cid and entry_id is not distinct from eid) then
   return jsonb_build_object('status','existing','sceneId',scene);
  end if;
  if exists(select 1 from public.calibre_spark_audio_jobs where owner=uid and status in ('queued','running')) then return jsonb_build_object('status','busy');end if;
  if (select count(*) from public.calibre_spark_audio_jobs where owner=uid)+n>72 then return jsonb_build_object('status','full');end if;
  scene_title:=left(coalesce(nullif(btrim(args->>'label'),''),'Narrated scene'),60);
  for item in select value from jsonb_array_elements(args->'parts') loop
   pos:=pos+1;
   if jsonb_typeof(item->'payload') is distinct from 'object' or octet_length((item->'payload')::text)>8192 then raise exception 'Invalid scene segment';end if;
   insert into public.calibre_spark_audio_jobs(id,owner,project_id,chapter_id,status,label,payload,scene_id,scene_position,scene_total,scene_title)
   values(gen_random_uuid(),uid,pid,cid,'queued',left(scene_title||' · '||pos::text||'/'||n::text||' · '||coalesce(item->>'speaker','Narrator'),100),item->'payload',scene,pos,n,scene_title)
   returning * into started;
   refs:=refs||jsonb_build_array(jsonb_build_object('id',started.id,'attempt',started.attempt));
  end loop;
  return jsonb_build_object('status','created','sceneId',scene,'refs',refs);
 when 'start' then
  if jid is null or pid is null or (cid is null)=(eid is null) or (cid is not null and audio_kind<>'speech') or (eid is not null and audio_kind not in ('ambience','effects','music','music-pro')) or jsonb_typeof(args->'payload') is distinct from 'object' or octet_length((args->'payload')::text)>(case when audio_kind='music-pro' then 30000 else 8192 end) then raise exception 'Invalid audio job'; end if;
  if job.id is not null then if job.audio_kind<>audio_kind then return jsonb_build_object('status','conflict'); end if; return jsonb_build_object('status','existing','id',job.id,'attempt',job.attempt); end if;
  if (select count(*) from public.calibre_spark_audio_jobs where owner=uid and status in ('queued','running'))>=3 then return jsonb_build_object('status','busy'); end if;
  if (select count(*) from public.calibre_spark_audio_jobs where owner=uid)>=72 then return jsonb_build_object('status','full'); end if;
  if audio_kind='music-pro' and (select count(*) from public.calibre_spark_audio_jobs where owner=uid and calibre_spark_audio_jobs.audio_kind='music-pro')>=6 then return jsonb_build_object('status','full');end if;
  insert into public.calibre_spark_audio_jobs(id,owner,project_id,chapter_id,entry_id,audio_kind,status,label,payload)
   values(jid,uid,pid,cid,eid,audio_kind,'queued',left(coalesce(args->>'label','Audio'),100),args->'payload') on conflict(id) do nothing returning * into job;
  if not found then return jsonb_build_object('status','conflict'); end if;
  return jsonb_build_object('status','created','id',job.id,'attempt',job.attempt);
 when 'load' then
  if job.id is null or token is distinct from job.attempt or job.status not in ('queued','running') or ((job.status='queued' and job.created_at<ts - (case when job.scene_id is null then interval '5 minutes' when job.scene_total>12 then interval '2 hours' else interval '30 minutes' end)) or (job.status='running' and coalesce(job.claimed_at,job.created_at)<ts-interval '5 minutes')) then return jsonb_build_object('status','stale'); end if;
  return jsonb_build_object('status','ready','payload',job.payload,'path',path,'audioKind',job.audio_kind);
 when 'reserve' then
  if job.id is null or token is distinct from job.attempt or job.status<>'queued' or job.ledger is not null or job.created_at<ts - (case when job.scene_id is null then interval '5 minutes' when job.scene_total>12 then interval '2 hours' else interval '30 minutes' end) then return jsonb_build_object('status','stale'); end if;
  if job.scene_id is not null and exists(select 1 from public.calibre_spark_audio_jobs where owner=uid and scene_id=job.scene_id and project_id=pid and chapter_id is not distinct from cid and entry_id is not distinct from eid and scene_position<job.scene_position and status in ('queued','running')) then return jsonb_build_object('status','stale'); end if;
  if mode is null or mode not in ('lite','thinking') then raise exception 'Invalid billing mode'; end if;
  if not public.check_rate_limit(uid,case when job.audio_kind='music-pro' then 'music_pro' else 'write' end,case when job.audio_kind='music-pro' then 6 when public.user_tier(uid)>=3 then 120 else 60 end,3600) then return jsonb_build_object('status','limited'); end if;
  charge:=public.spend_coins(uid,case when job.audio_kind='music-pro' then 'music_pro' when mode='thinking' then 'text_thinking' else 'write' end,'spark-audio:'||jid::text||':'||token::text);
  if charge is null then return jsonb_build_object('status','insufficient'); end if;
  update public.calibre_spark_audio_jobs set ledger=charge,status='running',claimed_at=ts where id=jid;
  return jsonb_build_object('status','reserved');
 when 'complete' then
  if job.id is null or token is distinct from job.attempt then return 'false'::jsonb; end if;
  if job.status='ready' then return 'true'::jsonb; end if;
  if job.status<>'running' or job.ledger is null or coalesce(job.claimed_at,job.created_at)<ts-interval '5 minutes' then return 'false'::jsonb; end if;
  update public.calibre_spark_audio_jobs set status='ready',payload=null,ledger=null,error=null where id=jid;
  return 'true'::jsonb;
 when 'fail' then
  -- Only an exact attempt may fail; an unclaimed worker may fail queued jobs only.
  update public.calibre_spark_audio_jobs set status='failed',payload=null,error=left(coalesce(args->>'error','Audio generation failed.'),300)
   where id=jid and owner=uid and project_id=pid and chapter_id is not distinct from cid and entry_id is not distinct from eid and attempt=token and
    (status='queued' or (status='running' and coalesce((args->>'claimed')::boolean,false)));
  return 'null'::jsonb;
 when 'list' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'chapterId',j.chapter_id,'entryId',j.entry_id,'audioKind',j.audio_kind,'label',j.label,'status',j.status,'createdAt',j.created_at,'error',j.error,'sceneId',j.scene_id,'scenePosition',j.scene_position,'sceneTotal',j.scene_total,'sceneTitle',j.scene_title) order by j.created_at desc),'[]'::jsonb)
   from public.calibre_spark_audio_jobs j where owner=uid and project_id=pid and status<>'expired'
   and exists(select 1 from public.project_members m where m.user_id=uid and m.project_id=pid and m.role in ('owner','editor'))
   and ((j.chapter_id is not null and exists(select 1 from public.chapters c where c.id=j.chapter_id and c.project_id=pid))
   or (j.entry_id is not null and exists(select 1 from public.lore_entries e where e.id=j.entry_id and e.project_id=pid and e.type in ('world','continent','kingdom','region','settlement','landmark','road','territory','biome','fauna','species','flora','civilisation','faction','religion','deity','magic','artefact','event','story','lore','instrument')))));
 when 'preview' then
  if job.id is null or job.status<>'ready' or job.result_removed or job.created_at<ts-interval '7 days' then return 'null'::jsonb; end if;
  return jsonb_build_object('path',path,'audioKind',job.audio_kind);
 when 'refunds' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'ledger',ledger)),'[]'::jsonb) from public.calibre_spark_audio_jobs where owner=uid and status='failed' and ledger is not null);
 when 'settle' then
  update public.calibre_spark_audio_jobs set ledger=null where owner=uid and id=jid and status='failed' and ledger=(args->>'ledger')::uuid;
  return 'null'::jsonb;
 when 'cleanup' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',owner::text||'/'||id::text||'/'||attempt::text||'.mp3')),'[]'::jsonb)
   from public.calibre_spark_audio_jobs where owner=uid and status in ('failed','expired') and not result_removed and greatest(created_at,coalesce(claimed_at,created_at))<ts-interval '15 minutes');
 when 'cleaned' then
  update public.calibre_spark_audio_jobs set result_removed=true where owner=uid and id=jid and status in ('failed','expired') and owner::text||'/'||id::text||'/'||attempt::text||'.mp3'=args->>'path';
  return 'null'::jsonb;
 else raise exception 'Unknown audio queue operation';
 end case;
end $$;
revoke all on function public.calibre_spark_audio_queue(text,jsonb) from public,anon,authenticated;
grant execute on function public.calibre_spark_audio_queue(text,jsonb) to service_role;
