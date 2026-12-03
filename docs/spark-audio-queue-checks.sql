-- Run only against the isolated fixture database, after the proposed queue contract.
do $$
begin
 if has_table_privilege('authenticated','public.calibre_spark_audio_jobs','SELECT') or has_function_privilege('anon','public.calibre_spark_audio_queue(text,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.calibre_spark_audio_queue(text,jsonb)','EXECUTE') then raise exception 'Client can access service queue';end if;
end $$;
set role service_role;
do $$
declare
 request jsonb:='{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","chapterId":"00000000-0000-4000-8000-000000000003","id":"00000000-0000-4000-8000-000000000004","payload":{"model":"test","input":"Hello","response_format":"mp3"}}';
 result jsonb; exact jsonb; other jsonb;
begin
 other:=request||'{"owner":"00000000-0000-4000-8000-000000000009"}';
 if public.calibre_spark_audio_queue('start',other)->>'status'<>'denied' then raise exception 'Cross-account enqueue allowed';end if;
 result:=public.calibre_spark_audio_queue('start',request);
 if result->>'status'<>'created' then raise exception 'Create failed: %',result;end if;
 exact:=request||jsonb_build_object('attempt',result->>'attempt','mode','lite');
 if public.calibre_spark_audio_queue('start',request)->>'status'<>'existing' then raise exception 'Duplicate enqueue not recognised';end if;
 if public.calibre_spark_audio_queue('reserve',exact)->>'status'<>'reserved' then raise exception 'Reserve failed';end if;
 if public.calibre_spark_audio_queue('reserve',exact)->>'status'<>'stale' then raise exception 'Duplicate reservation allowed';end if;
 if (select count(*) from public.audio_test_charges)<>1 then raise exception 'Duplicate charge';end if;
 if public.calibre_spark_audio_queue('complete',exact)<>'true'::jsonb then raise exception 'Completion failed';end if;
 if public.calibre_spark_audio_queue('preview',exact)->>'path' is null then raise exception 'Result missing';end if;
 if public.calibre_spark_audio_queue('preview',other)->>'status'<>'denied' then raise exception 'Cross-account preview allowed';end if;
 if public.calibre_spark_audio_queue('list',other)<>'[]'::jsonb then raise exception 'Cross-account list exposed';end if;
end $$;
reset role;
update public.project_members set role='viewer';
set role service_role;
do $$
begin
 if public.calibre_spark_audio_queue('preview','{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","chapterId":"00000000-0000-4000-8000-000000000003","id":"00000000-0000-4000-8000-000000000004"}')->>'status'<>'denied' then raise exception 'Revoked access still allowed';end if;
end $$;
reset role;
