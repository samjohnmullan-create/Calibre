CREATE OR REPLACE FUNCTION public.owner_tier(_user uuid, _env text DEFAULT NULL::text)
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT greatest(
    CASE WHEN EXISTS (SELECT 1 FROM beta_members WHERE user_id=_user) THEN 1 ELSE 0 END,
    coalesce((SELECT max(CASE WHEN price_id LIKE 'guildhall%' THEN 3 WHEN price_id LIKE 'master_smith%' THEN 2 WHEN price_id LIKE 'smith%' THEN 1 ELSE 0 END)
      FROM subscriptions WHERE user_id=_user AND (_env IS NULL OR environment=_env)
      AND ((status IN ('active','trialing','past_due') AND (current_period_end IS NULL OR current_period_end > now()))
        OR (status='canceled' AND current_period_end > now()))), 0));
$function$;
REVOKE EXECUTE ON FUNCTION public.owner_tier(uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_tier(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.user_tier(_user uuid, _env text DEFAULT NULL::text)
 RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> _user AND NOT EXISTS (
    SELECT 1 FROM projects p WHERE p.owner_id = _user AND (
      EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = auth.uid()))
  ) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN public.owner_tier(_user, _env);
END $function$;

CREATE OR REPLACE FUNCTION public.enforce_plan_limits()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE owner uuid; t integer; cnt integer;
BEGIN
  IF TG_TABLE_NAME = 'projects' THEN
    t := owner_tier(NEW.owner_id);
    SELECT count(*) INTO cnt FROM projects WHERE owner_id = NEW.owner_id;
    IF (t = 0 AND cnt >= 2) OR (t = 1 AND cnt >= 10) THEN RAISE EXCEPTION 'PLAN_LIMIT: Your plan allows % worlds. Upgrade for more.', CASE t WHEN 0 THEN 2 ELSE 10 END; END IF;
    RETURN NEW;
  END IF;
  SELECT owner_id INTO owner FROM projects WHERE id = NEW.project_id;
  t := owner_tier(owner);
  IF TG_TABLE_NAME = 'maps' THEN
    SELECT count(*) INTO cnt FROM maps WHERE project_id = NEW.project_id;
    IF t = 0 AND cnt >= 3 THEN RAISE EXCEPTION 'PLAN_LIMIT: The free plan allows 3 maps per world. Upgrade for unlimited maps.'; END IF;
  ELSIF TG_TABLE_NAME = 'chapters' THEN
    IF t = 0 THEN
      SELECT coalesce(sum(word_count),0) INTO cnt FROM chapters WHERE project_id = NEW.project_id AND id <> NEW.id;
      IF cnt + NEW.word_count > 15000 AND (TG_OP = 'INSERT' OR NEW.word_count > OLD.word_count) THEN RAISE EXCEPTION 'PLAN_LIMIT: The free plan allows 15,000 manuscript words per world. Upgrade for unlimited words.'; END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'project_members' THEN
    IF NEW.user_id <> owner THEN
      SELECT count(*) INTO cnt FROM project_members WHERE project_id = NEW.project_id AND user_id <> owner;
      IF cnt >= (CASE t WHEN 0 THEN 0 WHEN 1 THEN 5 WHEN 2 THEN 10 ELSE 25 END) THEN RAISE EXCEPTION 'PLAN_LIMIT: Your plan''s editor limit is reached. Upgrade for more editors.'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$;