set role service_role;
do $$
declare
 request jsonb:='{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","chapterId":"00000000-0000-4000-8000-000000000003","sceneId":"00000000-0000-4000-8000-000000000040","label":"Chapter"}';
 parts jsonb; r jsonb; first jsonb;
begin
 select jsonb_agg(jsonb_build_object('speaker','Narrator','payload',jsonb_build_object('model','test','input','Part '||i,'response_format','mp3'))) into parts from generate_series(1,20) i;
 begin
  perform public.calibre_spark_audio_queue('start_scene',request||jsonb_build_object('parts',parts));
  raise exception 'Unbounded scene accepted';
 exception when others then if SQLERRM<>'Invalid scene size' then raise;end if;end;
 r:=public.calibre_spark_audio_queue('start_scene',request||jsonb_build_object('parts',parts,'chapterBatch',true));
 if r->>'status'<>'created' or jsonb_array_length(r->'refs')<>20 then raise exception 'Chapter batch failed: %',r;end if;
 if public.calibre_spark_audio_queue('start_scene',request||jsonb_build_object('parts',parts,'chapterBatch',true))->>'status'<>'existing' then raise exception 'Duplicate chapter not recognized';end if;
 first:=request||(r->'refs'->0)||'{"mode":"lite"}';
 update public.calibre_spark_audio_jobs set created_at=clock_timestamp()-interval '45 minutes' where scene_id=(request->>'sceneId')::uuid;
 if public.calibre_spark_audio_queue('reserve',first)->>'status'<>'reserved' then raise exception 'Chapter expired too early';end if;
 if public.calibre_spark_audio_queue('complete',first)<>'true'::jsonb then raise exception 'Chapter clip complete failed';end if;
end $$;
reset role;
