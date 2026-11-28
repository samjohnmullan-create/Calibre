CREATE TABLE public.lore_gallery_images (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 lore_entry_id uuid NOT NULL REFERENCES public.lore_entries(id) ON DELETE CASCADE,
 storage_path text NOT NULL,
 caption text NOT NULL DEFAULT '' CHECK (length(caption) <= 500),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(lore_entry_id, storage_path),
 CHECK (storage_path LIKE project_id::text || '/%' AND position('..' in storage_path) = 0 AND position(chr(92) in storage_path) = 0)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lore_gallery_images TO authenticated;
GRANT ALL ON public.lore_gallery_images TO service_role;
ALTER TABLE public.lore_gallery_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gallery member reads" ON public.lore_gallery_images FOR SELECT TO authenticated USING (public.is_project_member(project_id) AND EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.id = lore_entry_id AND e.project_id = lore_gallery_images.project_id));
CREATE POLICY "gallery editor insert" ON public.lore_gallery_images FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id) AND EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.id = lore_entry_id AND e.project_id = lore_gallery_images.project_id));
CREATE POLICY "gallery editor update" ON public.lore_gallery_images FOR UPDATE TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id) AND EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.id = lore_entry_id AND e.project_id = lore_gallery_images.project_id));
CREATE POLICY "gallery editor delete" ON public.lore_gallery_images FOR DELETE TO authenticated USING (public.can_edit_project(project_id));
CREATE INDEX lore_gallery_project_entry ON public.lore_gallery_images(project_id, lore_entry_id);
CREATE OR REPLACE FUNCTION public.record_lore_artwork() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF NEW.cover_path IS NOT DISTINCT FROM OLD.cover_path AND NEW.properties IS NOT DISTINCT FROM OLD.properties THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO public.lore_gallery_images(project_id, lore_entry_id, storage_path)
 SELECT NEW.project_id, NEW.id, path FROM (
  SELECT NEW.cover_path AS path
  UNION
  SELECT p->>'value' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.properties) = 'array' THEN NEW.properties ELSE '[]'::jsonb END) p WHERE p->>'key' IN ('Token image','Banner image','Figure image','Clothing image')
 ) images WHERE path LIKE NEW.project_id::text || '/%' AND position('..' in path) = 0 AND position(chr(92) in path) = 0
 ON CONFLICT (lore_entry_id, storage_path) DO NOTHING;
 RETURN NEW;
END; $fn$;
CREATE TRIGGER record_lore_artwork AFTER INSERT OR UPDATE OF cover_path, properties ON public.lore_entries FOR EACH ROW EXECUTE FUNCTION public.record_lore_artwork();
INSERT INTO public.lore_gallery_images(project_id,lore_entry_id,storage_path)
SELECT e.project_id,e.id,images.path FROM public.lore_entries e CROSS JOIN LATERAL (
 SELECT e.cover_path AS path UNION SELECT p->>'value' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.properties) = 'array' THEN e.properties ELSE '[]'::jsonb END) p WHERE p->>'key' IN ('Token image','Banner image','Figure image','Clothing image')
) images WHERE images.path LIKE e.project_id::text || '/%' AND position('..' in images.path) = 0 AND position(chr(92) in images.path) = 0 ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.can_read_project_artwork(_name text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _project uuid;
BEGIN
 BEGIN _project := split_part(_name, '/', 1)::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 IF NOT public.is_project_member(_project) THEN RETURN false; END IF;
 IF public.can_edit_project(_project) THEN RETURN true; END IF;
 IF EXISTS (SELECT 1 FROM public.lore_gallery_images g JOIN public.lore_entries e ON e.id = g.lore_entry_id WHERE g.project_id = _project AND e.is_secret AND g.storage_path = _name) THEN RETURN false; END IF;
 IF split_part(_name, '/', 2) IN ('tokens','gallery') THEN
  RETURN (EXISTS (SELECT 1 FROM public.lore_gallery_images g JOIN public.lore_entries e ON e.id = g.lore_entry_id WHERE g.project_id = _project AND NOT e.is_secret AND g.storage_path = _name)
    OR EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id = _project AND NOT e.is_secret AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.properties) = 'array' THEN e.properties ELSE '[]'::jsonb END) p WHERE p->>'key' = 'Token image' AND p->>'value' = _name)))
    AND NOT EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id = _project AND e.is_secret AND (e.id::text = split_part(_name, '/', 3) OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.properties) = 'array' THEN e.properties ELSE '[]'::jsonb END) p WHERE p->>'value' = _name)));
 END IF;
 RETURN NOT EXISTS (SELECT 1 FROM public.lore_entries e WHERE e.project_id = _project AND e.is_secret AND (e.cover_path = _name OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.properties) = 'array' THEN e.properties ELSE '[]'::jsonb END) p WHERE p->>'value' = _name)));
END; $fn$;