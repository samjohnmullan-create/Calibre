CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  stripe_subscription_id text NOT NULL UNIQUE,
  stripe_customer_id text NOT NULL,
  product_id text NOT NULL,
  price_id text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'sandbox',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_subscriptions_user ON public.subscriptions(user_id, environment, created_at DESC);
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscriptions TO service_role;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own subscriptions readable" ON public.subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);

ALTER TABLE public.coin_wallets ADD COLUMN plan_balance integer NOT NULL DEFAULT 0, ADD COLUMN plan_granted_at timestamptz;

-- Tier: 0 free, 1 smith, 2 master smith, 3 guildhall. Beta members get Smith until launch.
CREATE OR REPLACE FUNCTION public.user_tier(_user uuid, _env text DEFAULT NULL)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT greatest(
    CASE WHEN EXISTS (SELECT 1 FROM beta_members WHERE user_id=_user) THEN 1 ELSE 0 END,
    coalesce((SELECT max(CASE WHEN price_id LIKE 'guildhall%' THEN 3 WHEN price_id LIKE 'master_smith%' THEN 2 WHEN price_id LIKE 'smith%' THEN 1 ELSE 0 END)
      FROM subscriptions WHERE user_id=_user AND (_env IS NULL OR environment=_env)
      AND ((status IN ('active','trialing','past_due') AND (current_period_end IS NULL OR current_period_end > now()))
        OR (status='canceled' AND current_period_end > now()))), 0));
$$;
REVOKE EXECUTE ON FUNCTION public.user_tier(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_tier(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.paid_tier(_user uuid, _env text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT max(CASE WHEN price_id LIKE 'guildhall%' THEN 3 WHEN price_id LIKE 'master_smith%' THEN 2 WHEN price_id LIKE 'smith%' THEN 1 ELSE 0 END)
    FROM subscriptions WHERE user_id=_user AND environment=_env
    AND ((status IN ('active','trialing','past_due') AND (current_period_end IS NULL OR current_period_end > now()))
      OR (status='canceled' AND current_period_end > now()))), 0);
$$;
REVOKE EXECUTE ON FUNCTION public.paid_tier(uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.paid_tier(uuid, text) TO service_role;

-- Monthly plan coins: roll over, but plan coins never exceed two months' allowance. Bought coins are untouched.
CREATE OR REPLACE FUNCTION public.grant_plan_coins(_env text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); t integer; allowance integer; w coin_wallets; add integer; n integer := 0;
BEGIN
  IF uid IS NULL OR _env NOT IN ('sandbox','live') THEN RETURN 0; END IF;
  t := paid_tier(uid, _env);
  allowance := CASE t WHEN 1 THEN 150 WHEN 2 THEN 400 WHEN 3 THEN 1200 ELSE 0 END;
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

-- Spending uses plan coins first so bought coins last longest.
CREATE OR REPLACE FUNCTION public.spend_coins(_user uuid, _action text, _ref text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c integer; lid uuid;
BEGIN
  SELECT coins INTO c FROM coin_prices WHERE action=_action;
  IF c IS NULL THEN RAISE EXCEPTION 'unknown action'; END IF;
  UPDATE coin_wallets SET balance = balance - c, plan_balance = greatest(0, plan_balance - c), updated_at = now() WHERE user_id=_user AND balance >= c;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO coin_ledger (user_id, delta, kind, action, ref) VALUES (_user, -c, 'spend', _action, _ref) RETURNING id INTO lid;
  RETURN lid;
END $$;

-- Free-tier limits: 2 worlds, 3 maps per world, 15,000 manuscript words; editors 0/3/10/25.
CREATE OR REPLACE FUNCTION public.enforce_plan_limits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE owner uuid; t integer; cnt integer;
BEGIN
  IF TG_TABLE_NAME = 'projects' THEN
    t := user_tier(NEW.owner_id);
    SELECT count(*) INTO cnt FROM projects WHERE owner_id = NEW.owner_id;
    IF (t = 0 AND cnt >= 2) OR (t = 1 AND cnt >= 10) THEN RAISE EXCEPTION 'PLAN_LIMIT: Your plan allows % worlds. Upgrade for more.', CASE t WHEN 0 THEN 2 ELSE 10 END; END IF;
    RETURN NEW;
  END IF;
  SELECT owner_id INTO owner FROM projects WHERE id = NEW.project_id;
  t := user_tier(owner);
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
      IF cnt >= (CASE t WHEN 0 THEN 0 WHEN 1 THEN 3 WHEN 2 THEN 10 ELSE 25 END) THEN RAISE EXCEPTION 'PLAN_LIMIT: Your plan''s editor limit is reached. Upgrade for more editors.'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER projects_plan_limit BEFORE INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();
CREATE TRIGGER maps_plan_limit BEFORE INSERT ON public.maps FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();
CREATE TRIGGER chapters_plan_limit BEFORE INSERT OR UPDATE OF word_count ON public.chapters FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();
CREATE TRIGGER members_plan_limit BEFORE INSERT ON public.project_members FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();