-- Review-only deployment SQL. Apply only to the confirmed Calibre database after policy review.
-- Account-owned private copies, grouped by world. Existing artwork buckets are unchanged.
BEGIN;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('world-audio','world-audio',false,33554432,ARRAY['audio/mpeg','audio/wav'])
ON CONFLICT (id) DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='world-audio' AND public=false AND file_size_limit=33554432 AND allowed_mime_types=ARRAY['audio/mpeg','audio/wav']) THEN RAISE EXCEPTION 'Unexpected world-audio configuration'; END IF;
END $$;
CREATE POLICY "world audio own read" ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='world-audio' AND owner_id=(select auth.uid()::text) AND split_part(name,'/',1)=(select auth.uid()::text));
CREATE POLICY "world audio own insert" ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='world-audio' AND owner_id=(select auth.uid()::text) AND split_part(name,'/',1)=(select auth.uid()::text)
 AND array_length(string_to_array(name,'/'),1)=3
 AND split_part(name,'/',3) ~ '^(voice|dialogue|ambience|effects|music|scene|mix)_[a-z0-9][a-z0-9-]{0,47}_[0-9a-f-]{36}\.(mp3|wav)$'
 AND EXISTS(SELECT 1 FROM public.projects p WHERE p.id::text=split_part(name,'/',2) AND public.can_edit_project(p.id)));
CREATE POLICY "world audio own delete" ON storage.objects FOR DELETE TO authenticated
 USING(bucket_id='world-audio' AND owner_id=(select auth.uid()::text) AND split_part(name,'/',1)=(select auth.uid()::text));
-- Restrictive guard ensures broader policies cannot authorize other accounts in the audio bucket.
CREATE POLICY "world audio account guard" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
 USING(bucket_id<>'world-audio' OR (owner_id=(select auth.uid()::text) AND split_part(name,'/',1)=(select auth.uid()::text)))
 WITH CHECK(bucket_id<>'world-audio' OR (owner_id=(select auth.uid()::text) AND split_part(name,'/',1)=(select auth.uid()::text) AND array_length(string_to_array(name,'/'),1)=3
 AND split_part(name,'/',3) ~ '^(voice|dialogue|ambience|effects|music|scene|mix)_[a-z0-9][a-z0-9-]{0,47}_[0-9a-f-]{36}\.(mp3|wav)$'
 AND EXISTS(SELECT 1 FROM public.projects p WHERE p.id::text=split_part(name,'/',2) AND public.can_edit_project(p.id))));
CREATE POLICY "world audio no update" ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'world-audio') WITH CHECK(bucket_id<>'world-audio');
CREATE POLICY "world audio anon deny" ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(bucket_id<>'world-audio') WITH CHECK(bucket_id<>'world-audio');
COMMIT;
