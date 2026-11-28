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
  INSERT INTO beta_members (user_id, invite_code) VALUES (uid, 'world:' || left(_code, 8)) ON CONFLICT (user_id) DO NOTHING;
  RETURN i.project_id;
END $$;