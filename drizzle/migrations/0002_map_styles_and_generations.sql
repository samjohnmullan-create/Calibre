CREATE TABLE public.map_styles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  rules jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  source_map_id uuid REFERENCES public.maps(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.map_styles TO authenticated;
GRANT ALL ON public.map_styles TO service_role;
ALTER TABLE public.map_styles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON public.map_styles FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE POLICY "editors insert" ON public.map_styles FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors update" ON public.map_styles FOR UPDATE TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors delete" ON public.map_styles FOR DELETE TO authenticated USING (public.can_edit_project(project_id));
CREATE TRIGGER map_styles_touch BEFORE UPDATE ON public.map_styles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE INDEX map_styles_project_idx ON public.map_styles(project_id);

CREATE TABLE public.map_generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  map_id uuid REFERENCES public.maps(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('world','region','settlement')),
  style_ref text,
  style_version integer,
  brief text,
  settlement_plan jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.map_generations TO authenticated;
GRANT ALL ON public.map_generations TO service_role;
ALTER TABLE public.map_generations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON public.map_generations FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE POLICY "editors insert" ON public.map_generations FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors delete" ON public.map_generations FOR DELETE TO authenticated USING (public.can_edit_project(project_id));
CREATE INDEX map_generations_map_idx ON public.map_generations(map_id);

ALTER TABLE public.maps ADD COLUMN style_ref text;
ALTER TABLE public.maps ADD COLUMN generated boolean NOT NULL DEFAULT false;