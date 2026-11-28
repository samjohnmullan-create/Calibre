CREATE TABLE public.banner_ai_access (project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE, model text NOT NULL, reason text NOT NULL, status integer NOT NULL, PRIMARY KEY(project_id, model));
GRANT SELECT ON public.banner_ai_access TO authenticated;
GRANT ALL ON public.banner_ai_access TO service_role;
ALTER TABLE public.banner_ai_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Project members can read banner AI status" ON public.banner_ai_access FOR SELECT TO authenticated USING (public.is_project_member(project_id));