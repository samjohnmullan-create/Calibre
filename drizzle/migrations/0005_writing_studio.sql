CREATE TABLE public.manuscripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Untitled book',
  synopsis text,
  status text NOT NULL DEFAULT 'outline',
  target_word_count integer,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manuscripts TO authenticated;
GRANT ALL ON public.manuscripts TO service_role;
ALTER TABLE public.manuscripts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read manuscripts" ON public.manuscripts FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE POLICY "editors insert manuscripts" ON public.manuscripts FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors update manuscripts" ON public.manuscripts FOR UPDATE TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors delete manuscripts" ON public.manuscripts FOR DELETE TO authenticated USING (public.can_edit_project(project_id));
CREATE TRIGGER manuscripts_touch BEFORE UPDATE ON public.manuscripts FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.chapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  manuscript_id uuid NOT NULL REFERENCES public.manuscripts(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New chapter',
  summary text,
  content jsonb,
  content_text text NOT NULL DEFAULT '',
  word_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'outline',
  sort_order integer NOT NULL DEFAULT 0,
  pov_character_id uuid REFERENCES public.lore_entries(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.lore_entries(id) ON DELETE SET NULL,
  year integer,
  mentions uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chapters_manuscript_idx ON public.chapters(manuscript_id, sort_order);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chapters TO authenticated;
GRANT ALL ON public.chapters TO service_role;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read chapters" ON public.chapters FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE POLICY "editors insert chapters" ON public.chapters FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id) AND EXISTS (SELECT 1 FROM public.manuscripts m WHERE m.id = manuscript_id AND m.project_id = chapters.project_id));
CREATE POLICY "editors update chapters" ON public.chapters FOR UPDATE TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id) AND EXISTS (SELECT 1 FROM public.manuscripts m WHERE m.id = manuscript_id AND m.project_id = chapters.project_id));
CREATE POLICY "editors delete chapters" ON public.chapters FOR DELETE TO authenticated USING (public.can_edit_project(project_id));
CREATE TRIGGER chapters_touch BEFORE UPDATE ON public.chapters FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();