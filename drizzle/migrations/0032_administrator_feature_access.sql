CREATE OR REPLACE FUNCTION public.owner_tier(_user uuid, _env text DEFAULT NULL::text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT greatest(
  CASE WHEN EXISTS (SELECT 1 FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id WHERE r.user_id=_user AND r.role='admin' AND NOT coalesce(u.is_anonymous,false) AND (u.email_confirmed_at IS NOT NULL OR u.phone_confirmed_at IS NOT NULL)) THEN 3 ELSE 0 END,
  CASE WHEN EXISTS (SELECT 1 FROM beta_members WHERE user_id=_user) THEN 1 ELSE 0 END,
  coalesce((SELECT max(CASE WHEN price_id LIKE 'guildhall%' THEN 3 WHEN price_id LIKE 'master_smith%' THEN 2 WHEN price_id LIKE 'smith%' THEN 1 ELSE 0 END)
    FROM subscriptions WHERE user_id=_user AND (_env IS NULL OR environment=_env)
    AND ((status IN ('active','trialing','past_due') AND (current_period_end IS NULL OR current_period_end > now()))
      OR (status='canceled' AND current_period_end > now()))),0));
$function$;
REVOKE ALL ON FUNCTION public.owner_tier(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_tier(uuid,text) TO service_role;