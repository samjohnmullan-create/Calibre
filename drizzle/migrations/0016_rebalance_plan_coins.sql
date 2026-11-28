CREATE OR REPLACE FUNCTION public.grant_plan_coins(_env text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); t integer; allowance integer; w coin_wallets; add integer; n integer := 0;
BEGIN
  IF uid IS NULL OR _env NOT IN ('sandbox','live') THEN RETURN 0; END IF;
  t := paid_tier(uid, _env);
  allowance := CASE t WHEN 1 THEN 120 WHEN 2 THEN 250 WHEN 3 THEN 600 ELSE 0 END;
  IF allowance = 0 THEN RETURN 0; END IF;
  INSERT INTO coin_wallets (user_id, balance) VALUES (uid, 0) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO w FROM coin_wallets WHERE user_id=uid FOR UPDATE;
  WHILE n < 2 AND (w.plan_granted_at IS NULL OR w.plan_granted_at <= now() - interval '1 month') LOOP
    add := greatest(0, least(allowance, 2*allowance - w.plan_balance));
    w.plan_balance := w.plan_balance + add; w.balance := w.balance + add;
    w.plan_granted_at := CASE WHEN w.plan_granted_at IS NULL OR w.plan_granted_at < now() - interval '2 months' THEN now() ELSE w.plan_granted_at + interval '1 month' END;
    IF add > 0 THEN INSERT INTO coin_ledger (user_id, delta, kind, ref) VALUES (uid, add, 'grant', 'plan:' || _env || ':' || to_char(w.plan_granted_at, 'YYYY-MM-DD')); END IF;
    n := n + 1;
  END LOOP;
  UPDATE coin_wallets SET balance=w.balance, plan_balance=w.plan_balance, plan_granted_at=w.plan_granted_at, updated_at=now() WHERE user_id=uid;
  RETURN w.balance;
END $$;
REVOKE EXECUTE ON FUNCTION public.grant_plan_coins(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.grant_plan_coins(text) TO authenticated;