-- The existing account guard and bucket policies remain in place.
-- SECURITY INVOKER: the count can see only the caller's own library rows through RLS.
create schema if not exists calibre_audio_private;
revoke all on schema calibre_audio_private from public,anon;
grant usage on schema calibre_audio_private to authenticated;
create or replace function calibre_audio_private.library_has_room()
returns boolean language plpgsql volatile security invoker set search_path='' as $$
declare
 uid text := (select auth.uid())::text;
 item_count bigint;
 used_bytes bigint;
begin
 if uid is null then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended('world-audio:'||uid,0));
 select count(*),coalesce(sum(case when metadata->>'size' ~ '^[0-9]{1,12}$' then (metadata->>'size')::bigint else 33554432 end),0)
 into item_count,used_bytes from storage.objects where bucket_id='world-audio' and owner_id=uid and split_part(name,'/',1)=uid;
 -- Reserve a full 32 MiB for any new file, including Storage preflight operations
 -- where actual size may not yet be populated. Unknown existing sizes count as 32 MiB.
 return item_count<64 and used_bytes<=234881024;
end $$;
revoke all on function calibre_audio_private.library_has_room() from public,anon;
grant execute on function calibre_audio_private.library_has_room() to authenticated;
create policy "world audio account quota" on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'world-audio' or calibre_audio_private.library_has_room());
