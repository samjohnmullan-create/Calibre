CREATE TABLE public.unlimited_coin_accounts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.unlimited_coin_accounts TO service_role;

ALTER TABLE public.unlimited_coin_accounts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_unlimited_coins()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.unlimited_coin_accounts
      WHERE user_id = auth.uid()
    );
$function$;

REVOKE ALL ON FUNCTION public.has_unlimited_coins() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_unlimited_coins() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.spend_coins(_user uuid, _action text, _ref text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE c integer; lid uuid;
BEGIN
  SELECT coins INTO c FROM coin_prices WHERE action=_action;
  IF c IS NULL THEN RAISE EXCEPTION 'unknown action'; END IF;
  IF EXISTS (SELECT 1 FROM public.unlimited_coin_accounts WHERE user_id=_user) THEN
    RETURN '00000000-0000-0000-0000-000000000000'::uuid;
  END IF;
  UPDATE coin_wallets SET balance = balance - c, plan_balance = greatest(0, plan_balance - c), updated_at = now() WHERE user_id=_user AND balance >= c;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO coin_ledger (user_id, delta, kind, action, ref) VALUES (_user, -c, 'spend', _action, _ref) RETURNING id INTO lid;
  RETURN lid;
END
$function$;

REVOKE ALL ON FUNCTION public.spend_coins(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.spend_coins(uuid,text,text) TO service_role;