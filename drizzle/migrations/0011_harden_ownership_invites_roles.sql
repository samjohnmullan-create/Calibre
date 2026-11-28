CREATE OR REPLACE FUNCTION public.prevent_project_owner_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'project ownership cannot be transferred';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS projects_owner_immutable ON public.projects;
CREATE TRIGGER projects_owner_immutable
BEFORE UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.prevent_project_owner_change();

CREATE OR REPLACE FUNCTION public.admin_create_invites(_count integer, _note text)
RETURNS SETOF text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE i integer; h text; c text;
BEGIN
  IF NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR i IN 1..least(greatest(_count,1),100) LOOP
    h := upper(replace(gen_random_uuid()::text,'-',''));
    c := 'EK-' || substr(h,1,4) || '-' || substr(h,5,4) || '-' || substr(h,9,4) || '-' || substr(h,13,4);
    INSERT INTO invite_codes (code, note, created_by) VALUES (c, coalesce(_note,''), auth.uid());
    RETURN NEXT c;
  END LOOP;
END $$;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR _user_id = auth.uid() THEN
      EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    ELSE
      EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
      AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
  END
$$;