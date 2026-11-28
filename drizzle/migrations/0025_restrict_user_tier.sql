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
  RETURN greatest(
    CASE WHEN EXISTS (SELECT 1 FROM beta_members WHERE user_id=_user) THEN 1 ELSE 0 END,
    coalesce((SELECT max(CASE WHEN price_id LIKE 'guildhall%' THEN 3 WHEN price_id LIKE 'master_smith%' THEN 2 WHEN price_id LIKE 'smith%' THEN 1 ELSE 0 END)
      FROM subscriptions WHERE user_id=_user AND (_env IS NULL OR environment=_env)
      AND ((status IN ('active','trialing','past_due') AND (current_period_end IS NULL OR current_period_end > now()))
        OR (status='canceled' AND current_period_end > now()))), 0));
END $function$;