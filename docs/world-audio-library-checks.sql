-- First account has edit access in the fixture.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$
declare
 u text:='00000000-0000-4000-8000-000000000001';
 p text:='00000000-0000-4000-8000-000000000002';
begin
 if not calibre_audio_private.library_has_room() then raise exception 'Empty library denied';end if;
 for i in 1..64 loop
  insert into storage.objects values('world-audio',u,u||'/'||p||'/voice_test_'||gen_random_uuid()::text||'.mp3','{"size":1000}');
 end loop;
 if calibre_audio_private.library_has_room() then raise exception 'Count limit not enforced';end if;
 begin
  insert into storage.objects values('world-audio',u,u||'/'||p||'/voice_extra_'||gen_random_uuid()::text||'.mp3','{"size":1000}');
  raise exception 'Quota insert unexpectedly succeeded';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
-- Test foreign-account reads and a storage-byte budget independently.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',false);
do $$ begin if exists(select 1 from storage.objects where bucket_id='world-audio') then raise exception 'Cross-account library leak';end if;end $$;
reset role;
delete from storage.objects;
insert into storage.objects select 'world-audio','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002/voice_test_'||gen_random_uuid()::text||'.mp3','{"size":33554432}'::jsonb from generate_series(1,8);
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ begin if calibre_audio_private.library_has_room() then raise exception 'Byte budget not enforced';end if;end $$;
reset role;
