-- Synthetic database only. Existing single-job contract tests run first.
update public.project_members set role='editor';
set role service_role;
do $$
declare
 request jsonb:='{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","chapterId":"00000000-0000-4000-8000-000000000003","sceneId":"00000000-0000-4000-8000-000000000010","label":"Test scene","parts":[{"speaker":"Narrator","payload":{"model":"test","input":"Hello","response_format":"mp3"}},{"speaker":"Character","payload":{"model":"test","input":"Reply","response_format":"mp3"}}]}';
 r jsonb; first jsonb; second jsonb; before_charges integer;
begin
 select count(*) into before_charges from public.audio_test_charges;
 r:=public.calibre_spark_audio_queue('start_scene',request);
 if r->>'status'<>'created' or jsonb_array_length(r->'refs')<>2 then raise exception 'Scene create failed: %',r;end if;
 if public.calibre_spark_audio_queue('start_scene',request)->>'status'<>'existing' then raise exception 'Duplicate scene not recognised';end if;
 if public.calibre_spark_audio_queue('start_scene',request||'{"sceneId":"00000000-0000-4000-8000-000000000011"}')->>'status'<>'busy' then raise exception 'Concurrent scene allowed';end if;
 first:=request||(r->'refs'->0)||'{"mode":"lite"}';
 second:=request||(r->'refs'->1)||'{"mode":"lite"}';
 if public.calibre_spark_audio_queue('reserve',second)->>'status'<>'stale' then raise exception 'Out of order claim';end if;
 if public.calibre_spark_audio_queue('reserve',first)->>'status'<>'reserved' then raise exception 'First claim failed';end if;
 if public.calibre_spark_audio_queue('reserve',first)->>'status'<>'stale' then raise exception 'Repeated claim';end if;
 if public.calibre_spark_audio_queue('complete',first)<>'true'::jsonb then raise exception 'First complete failed';end if;
 update public.calibre_spark_audio_jobs set created_at=clock_timestamp()-interval '10 minutes' where id=(second->>'id')::uuid;
 if public.calibre_spark_audio_queue('reserve',second)->>'status'<>'reserved' then raise exception 'Queued scene expired too early';end if;
 if public.calibre_spark_audio_queue('complete',second)<>'true'::jsonb then raise exception 'Second complete failed';end if;
 if (select count(*) from public.audio_test_charges)<>before_charges+2 then raise exception 'Incorrect billing';end if;
 if (select count(*) from jsonb_array_elements(public.calibre_spark_audio_queue('list',request)) x where x->>'sceneId'=request->>'sceneId')<>2 then raise exception 'Scene metadata missing';end if;
end $$;
reset role;
