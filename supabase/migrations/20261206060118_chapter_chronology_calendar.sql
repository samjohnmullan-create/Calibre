-- Persist the author's chosen chapter calendar without rewriting existing chapter dates.
ALTER TABLE public.chapters ADD COLUMN year_realm_id uuid;
ALTER TABLE public.chapters ADD CONSTRAINT chapters_year_realm_project_fk
  FOREIGN KEY (project_id,year_realm_id) REFERENCES public.realms(project_id,id) ON DELETE SET NULL (year_realm_id);
CREATE INDEX chapters_year_realm_idx ON public.chapters(project_id,year_realm_id) WHERE year_realm_id IS NOT NULL;
