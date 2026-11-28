CREATE TABLE public.founding_members (
  user_id uuid PRIMARY KEY,
  founder_number integer NOT NULL UNIQUE CHECK (founder_number BETWEEN 1 AND 50),
  claimed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.founding_members TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.founding_members FROM anon, authenticated, service_role;
ALTER TABLE public.founding_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own founding membership" ON public.founding_members FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE FUNCTION public.protect_founding_membership() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Founding assignments are permanent and cannot be changed or recycled' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION public.protect_founding_membership() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER founding_members_immutable BEFORE UPDATE OR DELETE ON public.founding_members
FOR EACH ROW EXECUTE FUNCTION public.protect_founding_membership();

CREATE FUNCTION public.founding_status() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); n integer; remaining integer; verified boolean := false;
BEGIN
  SELECT founder_number INTO n FROM public.founding_members WHERE user_id = uid;
  SELECT 50 - count(*)::integer INTO remaining FROM public.founding_members;
  IF uid IS NOT NULL THEN
    SELECT (email_confirmed_at IS NOT NULL OR phone_confirmed_at IS NOT NULL) AND NOT coalesce(is_anonymous, false)
    INTO verified FROM auth.users WHERE id = uid;
  END IF;
  RETURN jsonb_build_object('founder_number', n, 'remaining', remaining, 'state',
    CASE WHEN n IS NOT NULL THEN 'claimed' WHEN remaining = 0 THEN 'full'
    WHEN uid IS NULL THEN 'signed_out' WHEN coalesce(verified, false) THEN 'eligible' ELSE 'unverified' END);
END;
$$;
REVOKE ALL ON FUNCTION public.founding_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.founding_status() TO anon, authenticated, service_role;

CREATE FUNCTION public.claim_founding_membership() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); n integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Please sign in to claim your place' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = uid AND NOT coalesce(is_anonymous, false)
    AND (email_confirmed_at IS NOT NULL OR phone_confirmed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Verify your account before claiming your place' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(20261123, 50);
  IF EXISTS (SELECT 1 FROM public.founding_members WHERE user_id = uid) THEN RETURN public.founding_status(); END IF;
  SELECT coalesce(max(founder_number), 0) + 1 INTO n FROM public.founding_members;
  IF n > 50 THEN RETURN public.founding_status(); END IF;
  INSERT INTO public.founding_members (user_id, founder_number) VALUES (uid, n);
  RETURN public.founding_status();
END;
$$;
REVOKE ALL ON FUNCTION public.claim_founding_membership() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.claim_founding_membership() TO authenticated;
COMMENT ON TABLE public.founding_members IS 'Permanent First Flame assignments. No user foreign key: deletion of an account must not recycle its number.';