-- REVIEW-ONLY SQL. Do not apply until the target Supabase project and existing policies are verified.
-- Private account-specific character audio. No service role or public URL required.
BEGIN;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('character-audio','character-audio',false,1500000,ARRAY['audio/mpeg'])
ON CONFLICT (id) DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='character-audio' AND public=false AND file_size_limit=1500000 AND allowed_mime_types=ARRAY['audio/mpeg']) THEN
  RAISE EXCEPTION 'Unexpected existing character-audio bucket settings';
 END IF;
END $$;
-- UUID/user/project/character/filename.mp3, exactly four segments.
-- Requiring a visible entry and current editor role denies cross-world paths and viewers.
CREATE POLICY "character audio own select" ON storage.objects FOR SELECT TO authenticated
 USING (bucket_id='character-audio' AND split_part(name,'/',1)=auth.uid()::text
 AND EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id::text=split_part(name,'/',2)
 AND e.id::text=split_part(name,'/',3) AND e.type IN ('character','ruler') AND public.can_edit_project(e.project_id)));
CREATE POLICY "character audio own insert" ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (bucket_id='character-audio' AND split_part(name,'/',1)=auth.uid()::text
 AND array_length(string_to_array(name,'/'),1)=4
 AND split_part(name,'/',4) ~ '^[a-z0-9][a-z0-9-]{0,39}_[0-9a-f-]{36}\.mp3$'
 AND EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id::text=split_part(name,'/',2)
 AND e.id::text=split_part(name,'/',3) AND e.type IN ('character','ruler') AND public.can_edit_project(e.project_id)));
CREATE POLICY "character audio own delete" ON storage.objects FOR DELETE TO authenticated
 USING (bucket_id='character-audio' AND split_part(name,'/',1)=auth.uid()::text
 AND EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id::text=split_part(name,'/',2)
 AND e.id::text=split_part(name,'/',3) AND public.can_edit_project(e.project_id)));
-- Restrictive policies guard against existing broad permissive storage policies.
CREATE POLICY "character audio authenticated guard" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
 USING (bucket_id<>'character-audio' OR (split_part(name,'/',1)=auth.uid()::text AND EXISTS
 (SELECT 1 FROM public.lore_entries e WHERE e.project_id::text=split_part(name,'/',2)
 AND e.id::text=split_part(name,'/',3) AND e.type IN ('character','ruler') AND public.can_edit_project(e.project_id))))
 WITH CHECK (bucket_id<>'character-audio' OR (split_part(name,'/',1)=auth.uid()::text AND array_length(string_to_array(name,'/'),1)=4
 AND split_part(name,'/',4) ~ '^[a-z0-9][a-z0-9-]{0,39}_[0-9a-f-]{36}\.mp3$'
 AND EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id::text=split_part(name,'/',2)
 AND e.id::text=split_part(name,'/',3) AND e.type IN ('character','ruler') AND public.can_edit_project(e.project_id))));
CREATE POLICY "character audio no update" ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(bucket_id<>'character-audio') WITH CHECK(bucket_id<>'character-audio');
CREATE POLICY "character audio anonymous deny" ON storage.objects AS RESTRICTIVE FOR ALL TO anon
 USING(bucket_id<>'character-audio') WITH CHECK(bucket_id<>'character-audio');
COMMIT;
