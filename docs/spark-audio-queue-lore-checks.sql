set role service_role;
do $$
declare
 request jsonb:='{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","entryId":"00000000-0000-4000-8000-000000000020","id":"00000000-0000-4000-8000-000000000021","audioKind":"music","payload":{"prompt":"Test"}}';
 r jsonb; exact jsonb; before_charges integer;
begin
 select count(*) into before_charges from public.audio_test_charges;
 r:=public.calibre_spark_audio_queue('start',request);
 if r->>'status'<>'created' then raise exception 'Lore audio enqueue failed: %',r;end if;
 exact:=request||jsonb_build_object('attempt',r->>'attempt','mode','lite');
 if public.calibre_spark_audio_queue('load',exact)->>'audioKind'<>'music' then raise exception 'Audio kind missing';end if;
 if public.calibre_spark_audio_queue('reserve',exact)->>'status'<>'reserved' then raise exception 'Reservation failed';end if;
 if public.calibre_spark_audio_queue('reserve',exact)->>'status'<>'stale' then raise exception 'Repeated reservation';end if;
 if public.calibre_spark_audio_queue('complete',exact)<>'true'::jsonb then raise exception 'Completion failed';end if;
 if public.calibre_spark_audio_queue('preview',exact)->>'audioKind'<>'music' then raise exception 'Music metadata missing';end if;
 if public.calibre_spark_audio_queue('preview',exact||'{"entryId":"00000000-0000-4000-8000-000000000099"}')->>'status'<>'denied' then raise exception 'Wrong entry allowed';end if;
 if (select count(*) from public.audio_test_charges)<>before_charges+1 then raise exception 'Duplicate charge';end if;
 if (select count(*) from jsonb_array_elements(public.calibre_spark_audio_queue('list',request)) x where x->>'entryId'=request->>'entryId')<>1 then raise exception 'Lore audio missing from list';end if;
end $$;
reset role;
delete from public.lore_entries;
set role service_role;
do $$
begin
 if public.calibre_spark_audio_queue('preview','{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","entryId":"00000000-0000-4000-8000-000000000020","id":"00000000-0000-4000-8000-000000000021"}')->>'status'<>'denied' then raise exception 'Deleted entry accessible';end if;
end $$;
reset role;
