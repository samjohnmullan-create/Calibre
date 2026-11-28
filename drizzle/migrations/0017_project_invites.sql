CREATE TABLE public.project_invites (
  code text PRIMARY KEY DEFAULT encode(extensions.gen_random_bytes(12), 'hex'),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'editor' CHECK (role IN ('editor','viewer')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_by uuid,
  accepted_at timestamptz,
  revoked boolean NOT NULL DEFAULT false
);
CREATE INDEX project_invites_project_idx ON public.project_invites(project_id);
GRANT SELECT ON public.project_invites TO authenticated;
GRANT ALL ON public.project_invites TO service_role;
ALTER TABLE public.project_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owners read invites" ON public.project_invites FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.create_project_invite(_project uuid, _role text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE c text; owner uuid; t int; cnt int;
BEGIN
  SELECT owner_id INTO owner FROM projects WHERE id = _project;
  IF owner IS NULL OR owner <> auth.uid() THEN RAISE EXCEPTION 'Only the world owner can invite people'; END IF;
  IF _role NOT IN ('editor','viewer') THEN RAISE EXCEPTION 'Invalid role'; END IF;
  t := user_tier(owner);
  SELECT count(*) INTO cnt FROM project_members WHERE project_id = _project AND user_id <> owner;
  IF cnt >= (CASE t WHEN 0 THEN 0 WHEN 1 THEN 3 WHEN 2 THEN 10 ELSE 25 END) THEN
    RAISE EXCEPTION 'PLAN_LIMIT: Your plan''s collaborator limit is reached. Upgrade for more.';
  END IF;
  INSERT INTO project_invites (project_id, role, created_by) VALUES (_project, _role, auth.uid()) RETURNING code INTO c;
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.preview_project_invite(_code text)
RETURNS TABLE(project_id uuid, project_name text, role text, valid boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.project_id, p.name, i.role, (NOT i.revoked AND i.accepted_by IS NULL AND i.expires_at > now())
  FROM project_invites i JOIN projects p ON p.id = i.project_id WHERE i.code = _code;
$$;

CREATE OR REPLACE FUNCTION public.accept_project_invite(_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i project_invites; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT * INTO i FROM project_invites WHERE code = _code FOR UPDATE;
  IF i.code IS NULL OR i.revoked OR i.expires_at <= now() THEN RAISE EXCEPTION 'This invite is invalid or has expired'; END IF;
  IF EXISTS (SELECT 1 FROM project_members WHERE project_id = i.project_id AND user_id = uid) THEN RETURN i.project_id; END IF;
  IF i.accepted_by IS NOT NULL THEN RAISE EXCEPTION 'This invite has already been used'; END IF;
  INSERT INTO project_members (project_id, user_id, role) VALUES (i.project_id, uid, i.role);
  UPDATE project_invites SET accepted_by = uid, accepted_at = now() WHERE code = _code;
  RETURN i.project_id;
END $$;

CREATE OR REPLACE FUNCTION public.revoke_project_invite(_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE project_invites i SET revoked = true FROM projects p
  WHERE i.code = _code AND p.id = i.project_id AND p.owner_id = auth.uid();
END $$;

CREATE OR REPLACE FUNCTION public.list_project_members(_project uuid)
RETURNS TABLE(user_id uuid, role text, display_name text, email text, joined_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.user_id, m.role, pr.display_name,
    CASE WHEN (SELECT owner_id FROM projects WHERE id = _project) = auth.uid() OR m.user_id = auth.uid() THEN u.email::text END,
    m.created_at
  FROM project_members m LEFT JOIN profiles pr ON pr.id = m.user_id LEFT JOIN auth.users u ON u.id = m.user_id
  WHERE m.project_id = _project AND is_project_member(_project)
  ORDER BY (m.role = 'owner') DESC, m.created_at;
$$;

CREATE OR REPLACE FUNCTION public.set_project_member_role(_project uuid, _user uuid, _role text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _role NOT IN ('editor','viewer') THEN RAISE EXCEPTION 'Invalid role'; END IF;
  IF NOT EXISTS (SELECT 1 FROM projects WHERE id = _project AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Only the world owner can change roles'; END IF;
  UPDATE project_members SET role = _role WHERE project_id = _project AND user_id = _user AND role <> 'owner';
END $$;

CREATE OR REPLACE FUNCTION public.remove_project_member(_project uuid, _user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (_user = auth.uid() OR EXISTS (SELECT 1 FROM projects WHERE id = _project AND owner_id = auth.uid())) THEN
    RAISE EXCEPTION 'Only the world owner can remove people';
  END IF;
  DELETE FROM project_members WHERE project_id = _project AND user_id = _user AND role <> 'owner';
END $$;

REVOKE EXECUTE ON FUNCTION public.create_project_invite(uuid, text), public.preview_project_invite(text), public.accept_project_invite(text), public.revoke_project_invite(text), public.list_project_members(uuid), public.set_project_member_role(uuid, uuid, text), public.remove_project_member(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_project_invite(uuid, text), public.preview_project_invite(text), public.accept_project_invite(text), public.revoke_project_invite(text), public.list_project_members(uuid), public.set_project_member_role(uuid, uuid, text), public.remove_project_member(uuid, uuid) TO authenticated;