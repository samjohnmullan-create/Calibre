
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  theme text NOT NULL DEFAULT 'dark',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile select" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid());

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  description text,
  template text NOT NULL DEFAULT 'world',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.project_members (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'editor' CHECK (role IN ('owner','editor','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;
GRANT SELECT ON public.project_members TO authenticated;
GRANT ALL ON public.project_members TO service_role;

CREATE OR REPLACE FUNCTION public.is_project_member(_project uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.project_members WHERE project_id = _project AND user_id = auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.can_edit_project(_project uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.project_members WHERE project_id = _project AND user_id = auth.uid() AND role IN ('owner','editor'))
$$;

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read projects" ON public.projects FOR SELECT TO authenticated USING (owner_id = auth.uid() OR public.is_project_member(id));
CREATE POLICY "create own projects" ON public.projects FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "editors update projects" ON public.projects FOR UPDATE TO authenticated USING (public.can_edit_project(id));
CREATE POLICY "owner deletes project" ON public.projects FOR DELETE TO authenticated USING (owner_id = auth.uid());
CREATE POLICY "members read membership" ON public.project_members FOR SELECT TO authenticated USING (public.is_project_member(project_id));
CREATE TRIGGER projects_touch BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.realms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  parent_realm_id uuid REFERENCES public.realms(id) ON DELETE SET NULL,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'world',
  coordinate_system text NOT NULL DEFAULT 'flat_xy' CHECK (coordinate_system IN ('flat_xy','lat_lon','abstract')),
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.lore_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  key text NOT NULL,
  label text NOT NULL,
  category text NOT NULL DEFAULT 'custom',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, key)
);

CREATE TABLE public.lore_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  realm_id uuid REFERENCES public.realms(id) ON DELETE SET NULL,
  type text NOT NULL DEFAULT 'idea',
  name text NOT NULL,
  summary text,
  body jsonb,
  body_text text,
  properties jsonb NOT NULL DEFAULT '[]'::jsonb,
  tags text[] NOT NULL DEFAULT '{}',
  mentions uuid[] NOT NULL DEFAULT '{}',
  cover_path text,
  is_favorite boolean NOT NULL DEFAULT false,
  start_year integer,
  end_year integer,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  search tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce(name,'')), 'A') ||
    setweight(to_tsvector('simple', coalesce(summary,'')), 'B') ||
    setweight(to_tsvector('simple', coalesce(body_text,'')), 'C')
  ) STORED
);
CREATE INDEX lore_entries_project_idx ON public.lore_entries(project_id, updated_at DESC);
CREATE INDEX lore_entries_search_idx ON public.lore_entries USING gin(search);
CREATE INDEX lore_entries_mentions_idx ON public.lore_entries USING gin(mentions);
CREATE TRIGGER lore_touch BEFORE UPDATE ON public.lore_entries FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.entity_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES public.lore_entries(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES public.lore_entries(id) ON DELETE CASCADE,
  rel_type text NOT NULL,
  valid_from integer,
  valid_to integer,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, target_id, rel_type),
  CHECK (source_id <> target_id)
);

CREATE TABLE public.revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  lore_entry_id uuid NOT NULL REFERENCES public.lore_entries(id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  realm_id uuid REFERENCES public.realms(id) ON DELETE SET NULL,
  parent_map_id uuid REFERENCES public.maps(id) ON DELETE SET NULL,
  lore_entry_id uuid REFERENCES public.lore_entries(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  scale text NOT NULL DEFAULT 'region',
  image_path text,
  width integer,
  height integer,
  coverage jsonb,
  transform jsonb,
  calibration_status text NOT NULL DEFAULT 'uncalibrated' CHECK (calibration_status IN ('uncalibrated','approximate','calibrated')),
  calibration_error double precision,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER maps_touch BEFORE UPDATE ON public.maps FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.map_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  map_id uuid NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  storage_path text NOT NULL,
  mime text,
  size_bytes bigint,
  width integer,
  height integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.map_anchors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  map_id uuid NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  label text,
  child_x double precision NOT NULL,
  child_y double precision NOT NULL,
  parent_x double precision NOT NULL,
  parent_y double precision NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.overlay_layers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'custom',
  color text NOT NULL DEFAULT '#c8913a',
  visible boolean NOT NULL DEFAULT true,
  opacity double precision NOT NULL DEFAULT 1,
  locked boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.map_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  map_id uuid NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  layer_id uuid REFERENCES public.overlay_layers(id) ON DELETE SET NULL,
  lore_entry_id uuid REFERENCES public.lore_entries(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('marker','line','area','label')),
  geometry jsonb NOT NULL,
  style jsonb NOT NULL DEFAULT '{}'::jsonb,
  label text,
  note text,
  valid_from integer,
  valid_to integer,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX map_features_map_idx ON public.map_features(map_id);
CREATE INDEX map_features_lore_idx ON public.map_features(lore_entry_id);
CREATE TRIGGER features_touch BEFORE UPDATE ON public.map_features FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['realms','lore_types','lore_entries','entity_relationships','revisions','maps','map_assets','map_anchors','overlay_layers','map_features','saved_views'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "members read" ON public.%I FOR SELECT TO authenticated USING (public.is_project_member(project_id))', t);
    EXECUTE format('CREATE POLICY "editors insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.can_edit_project(project_id))', t);
    EXECUTE format('CREATE POLICY "editors update" ON public.%I FOR UPDATE TO authenticated USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id))', t);
    EXECUTE format('CREATE POLICY "editors delete" ON public.%I FOR DELETE TO authenticated USING (public.can_edit_project(project_id))', t);
  END LOOP;
END $$;

-- cross-project integrity: referenced rows must share project
CREATE OR REPLACE FUNCTION public.check_same_project() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'entity_relationships' THEN
    IF (SELECT count(*) FROM lore_entries WHERE id IN (NEW.source_id, NEW.target_id) AND project_id = NEW.project_id) <> 2 THEN
      RAISE EXCEPTION 'relationship crosses projects';
    END IF;
  ELSIF TG_TABLE_NAME = 'map_features' THEN
    IF NOT EXISTS (SELECT 1 FROM maps WHERE id = NEW.map_id AND project_id = NEW.project_id) THEN RAISE EXCEPTION 'map not in project'; END IF;
    IF NEW.lore_entry_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM lore_entries WHERE id = NEW.lore_entry_id AND project_id = NEW.project_id) THEN RAISE EXCEPTION 'lore not in project'; END IF;
  ELSIF TG_TABLE_NAME = 'maps' THEN
    IF NEW.parent_map_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM maps WHERE id = NEW.parent_map_id AND project_id = NEW.project_id) THEN RAISE EXCEPTION 'parent map not in project'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rel_same_project BEFORE INSERT OR UPDATE ON public.entity_relationships FOR EACH ROW EXECUTE FUNCTION public.check_same_project();
CREATE TRIGGER feat_same_project BEFORE INSERT OR UPDATE ON public.map_features FOR EACH ROW EXECUTE FUNCTION public.check_same_project();
CREATE TRIGGER maps_same_project BEFORE INSERT OR UPDATE ON public.maps FOR EACH ROW EXECUTE FUNCTION public.check_same_project();

-- new project: owner membership + default layers
CREATE OR REPLACE FUNCTION public.handle_new_project() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO project_members (project_id, user_id, role) VALUES (NEW.id, NEW.owner_id, 'owner');
  INSERT INTO overlay_layers (project_id, name, category, color, sort) VALUES
    (NEW.id, 'Political Borders', 'political', '#b5523b', 0),
    (NEW.id, 'Settlements', 'settlements', '#d9a441', 1),
    (NEW.id, 'Natural Geography', 'natural', '#6f8f5a', 2),
    (NEW.id, 'Biomes', 'biomes', '#4f8a7a', 3),
    (NEW.id, 'Roads and Trade', 'infrastructure', '#a07850', 4),
    (NEW.id, 'Magical Phenomena', 'magical', '#5f88b8', 5),
    (NEW.id, 'Personal Notes', 'notes', '#9a9a9a', 6);
  RETURN NEW;
END $$;
CREATE TRIGGER on_project_created AFTER INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION public.handle_new_project();

-- storage: private bucket, first folder = project id
CREATE POLICY "project files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'project-files' AND public.is_project_member(((storage.foldername(name))[1])::uuid));
CREATE POLICY "project files insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'project-files' AND public.can_edit_project(((storage.foldername(name))[1])::uuid));
CREATE POLICY "project files update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'project-files' AND public.can_edit_project(((storage.foldername(name))[1])::uuid));
CREATE POLICY "project files delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'project-files' AND public.can_edit_project(((storage.foldername(name))[1])::uuid));
