CREATE TABLE public.calendars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  year_suffix text,
  months jsonb NOT NULL DEFAULT '[]'::jsonb,
  weekdays jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendars TO authenticated;
GRANT ALL ON public.calendars TO service_role;
ALTER TABLE public.calendars ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON public.calendars FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE POLICY "editors insert" ON public.calendars FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors update" ON public.calendars FOR UPDATE TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors delete" ON public.calendars FOR DELETE TO authenticated USING (public.can_edit_project(project_id));
CREATE TRIGGER calendars_touch BEFORE UPDATE ON public.calendars FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.eras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  calendar_id uuid REFERENCES public.calendars(id) ON DELETE SET NULL,
  name text NOT NULL,
  start_year integer NOT NULL,
  end_year integer,
  color text NOT NULL DEFAULT '#c8913a',
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.eras TO authenticated;
GRANT ALL ON public.eras TO service_role;
ALTER TABLE public.eras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON public.eras FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE POLICY "editors insert" ON public.eras FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors update" ON public.eras FOR UPDATE TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY "editors delete" ON public.eras FOR DELETE TO authenticated USING (public.can_edit_project(project_id));
CREATE INDEX eras_project_idx ON public.eras(project_id, start_year);
CREATE INDEX calendars_project_idx ON public.calendars(project_id);