CREATE OR REPLACE FUNCTION public.admin_create_invites(_count integer, _note text)
RETURNS SETOF text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i integer; h text; c text;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR i IN 1..least(greatest(_count,1),100) LOOP
    h := upper(replace(gen_random_uuid()::text,'-',''));
    c := 'EK-' || substr(h,1,4) || '-' || substr(h,5,4) || '-' || substr(h,9,4) || '-' || substr(h,13,4);
    INSERT INTO invite_codes (code, note, created_by) VALUES (c, coalesce(_note,''), auth.uid());
    RETURN NEXT c;
  END LOOP;
END $$;