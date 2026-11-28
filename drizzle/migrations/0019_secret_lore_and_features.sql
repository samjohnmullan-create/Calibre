ALTER TABLE public.lore_entries ADD COLUMN is_secret boolean NOT NULL DEFAULT false;
ALTER TABLE public.map_features ADD COLUMN is_secret boolean NOT NULL DEFAULT false;
DROP POLICY IF EXISTS "members read" ON public.lore_entries;
DROP POLICY IF EXISTS "members read" ON public.map_features;
CREATE POLICY "members read" ON public.lore_entries FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) AND (NOT is_secret OR public.can_edit_project(project_id)));
CREATE POLICY "members read" ON public.map_features FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) AND (NOT is_secret OR public.can_edit_project(project_id)));