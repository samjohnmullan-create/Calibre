-- Synthetic billing test, no live credits. The previous lore test removes its test entry.
insert into public.lore_entries values('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000002','instrument');
set role service_role;
do $$
declare
 request jsonb:='{"owner":"00000000-0000-4000-8000-000000000001","projectId":"00000000-0000-4000-8000-000000000002","entryId":"00000000-0000-4000-8000-000000000020","id":"00000000-0000-4000-8000-000000000031","audioKind":"music-pro","payload":{"model":"google/lyria-3-pro-preview","prompt":"Original song"}}';
 r jsonb; exact jsonb; before_charges integer;
begin
 select count(*) into before_charges from public.audio_test_charges;
 r:=public.calibre_spark_audio_queue('start',request);
 if r->>'status'<>'created' then raise exception 'Pro song enqueue failed: %',r;end if;
 exact:=request||jsonb_build_object('attempt',r->>'attempt','mode','lite');
 if public.calibre_spark_audio_queue('reserve',exact)->>'status'<>'reserved' then raise exception 'Pro reservation failed';end if;
 if public.calibre_spark_audio_queue('reserve',exact)->>'status'<>'stale' then raise exception 'Repeated Pro reservation';end if;
 if (select count(*) from public.audio_test_charges)<>before_charges+1 then raise exception 'Duplicate charge';end if;
 if not exists(select 1 from public.audio_test_charges where action='music_pro') then raise exception 'Wrong Pro charge';end if;
 if public.calibre_spark_audio_queue('complete',exact)<>'true'::jsonb then raise exception 'Pro completion failed';end if;
 if public.calibre_spark_audio_queue('preview',exact)->>'audioKind'<>'music-pro' then raise exception 'Pro metadata missing';end if;
end $$;
reset role;
