-- Additive realm chronology schema. No existing date values are altered.
ALTER TABLE public.realms ADD CONSTRAINT realms_chronology_project_key UNIQUE (project_id,id);
ALTER TABLE public.lore_entries ADD CONSTRAINT lore_chronology_project_key UNIQUE (project_id,id);
ALTER TABLE public.calendars
  ADD COLUMN realm_id uuid,
  ADD COLUMN year_format text NOT NULL DEFAULT 'number' CHECK (year_format IN ('number','gregorian','era')),
  ADD COLUMN before_year_label text,
  ADD COLUMN year_zero_label text,
  ADD CONSTRAINT calendar_chronology_realm_fk FOREIGN KEY (project_id,realm_id) REFERENCES public.realms(project_id,id) ON DELETE SET NULL (realm_id);
CREATE UNIQUE INDEX calendars_one_realm_default ON public.calendars(project_id,realm_id) WHERE realm_id IS NOT NULL AND is_default;
CREATE TABLE public.chronology_anchors (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  left_realm_id uuid NOT NULL,
  right_realm_id uuid NOT NULL,
  left_year integer NOT NULL,
  right_year integer NOT NULL,
  right_years_per_left_year numeric NOT NULL CHECK (right_years_per_left_year BETWEEN 0.000001 AND 1000000),
  PRIMARY KEY (project_id,left_realm_id,right_realm_id),
  CHECK (left_realm_id < right_realm_id),
  FOREIGN KEY (project_id,left_realm_id) REFERENCES public.realms(project_id,id) ON DELETE CASCADE,
  FOREIGN KEY (project_id,right_realm_id) REFERENCES public.realms(project_id,id) ON DELETE CASCADE
);
CREATE TABLE public.chronology_shared_events (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL,
  realm_id uuid NOT NULL,
  PRIMARY KEY (project_id,entry_id,realm_id),
  FOREIGN KEY (project_id,entry_id) REFERENCES public.lore_entries(project_id,id) ON DELETE CASCADE,
  FOREIGN KEY (project_id,realm_id) REFERENCES public.realms(project_id,id) ON DELETE CASCADE
);
CREATE INDEX chronology_shared_realm_idx ON public.chronology_shared_events(project_id,realm_id);
ALTER TABLE public.chronology_anchors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chronology_shared_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chronology_anchors,public.chronology_shared_events FROM PUBLIC,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.chronology_anchors,public.chronology_shared_events TO authenticated,service_role;
CREATE POLICY chronology_anchors_read ON public.chronology_anchors FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE POLICY chronology_anchors_edit ON public.chronology_anchors FOR ALL TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id));
CREATE POLICY chronology_shared_read ON public.chronology_shared_events FOR SELECT TO authenticated USING (
  public.is_project_member(project_id) AND EXISTS (SELECT 1 FROM public.lore_entries l WHERE l.id=entry_id AND l.project_id=chronology_shared_events.project_id));
CREATE POLICY chronology_shared_edit ON public.chronology_shared_events FOR ALL TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id));
