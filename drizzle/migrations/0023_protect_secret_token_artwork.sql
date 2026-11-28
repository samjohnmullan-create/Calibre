CREATE OR REPLACE FUNCTION public.can_read_project_artwork(_name text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _project uuid;
BEGIN
  BEGIN _project := split_part(_name, '/', 1)::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
  IF NOT public.is_project_member(_project) THEN RETURN false; END IF;
  IF public.can_edit_project(_project) THEN RETURN true; END IF;
  IF split_part(_name, '/', 2) = 'tokens' THEN
    RETURN EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id = _project AND NOT e.is_secret AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.properties) = 'array' THEN e.properties ELSE '[]'::jsonb END) p WHERE p->>'key' = 'Token image' AND p->>'value' = _name))
      AND NOT EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id = _project AND e.is_secret AND (e.id::text = split_part(_name, '/', 3) OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.properties) = 'array' THEN e.properties ELSE '[]'::jsonb END) p WHERE p->>'value' = _name)));
  END IF;
  RETURN NOT EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id = _project AND e.is_secret AND (e.cover_path = _name OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.properties) = 'array' THEN e.properties ELSE '[]'::jsonb END) p WHERE p->>'value' = _name)));
END; $$;
REVOKE ALL ON FUNCTION public.can_read_project_artwork(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_project_artwork(text) TO authenticated, service_role;
ALTER POLICY "project files read" ON storage.objects TO authenticated USING (bucket_id = 'project-files' AND public.can_read_project_artwork(name));