DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('admin','user'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;

CREATE TABLE public.invite_codes (
  code text PRIMARY KEY,
  note text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_by uuid UNIQUE,
  used_at timestamptz,
  revoked boolean NOT NULL DEFAULT false
);
GRANT SELECT ON public.invite_codes TO authenticated;
GRANT ALL ON public.invite_codes TO service_role;
ALTER TABLE public.invite_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read invites" ON public.invite_codes FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.beta_members (
  user_id uuid PRIMARY KEY,
  invite_code text,
  joined_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.beta_members TO authenticated;
GRANT ALL ON public.beta_members TO service_role;
ALTER TABLE public.beta_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own membership" ON public.beta_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
-- Existing accounts keep access.
INSERT INTO public.beta_members (user_id, invite_code) SELECT id, 'founding' FROM auth.users ON CONFLICT DO NOTHING;

CREATE TABLE public.coin_prices (
  action text PRIMARY KEY,
  label text NOT NULL,
  coins integer NOT NULL CHECK (coins >= 0)
);
GRANT SELECT ON public.coin_prices TO authenticated;
GRANT ALL ON public.coin_prices TO service_role;
ALTER TABLE public.coin_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone signed in reads prices" ON public.coin_prices FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins edit prices" ON public.coin_prices FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin'));
GRANT UPDATE ON public.coin_prices TO authenticated;
INSERT INTO public.coin_prices (action,label,coins) VALUES
 ('text','Spark writing & analysis',2),
 ('image','Banner, figure or outfit image',8),
 ('map','Map image',10),
 ('map_hd','High-res map image',30),
 ('welcome','Welcome grant for new members',50);

CREATE TABLE public.coin_wallets (
  user_id uuid PRIMARY KEY,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.coin_wallets TO authenticated;
GRANT ALL ON public.coin_wallets TO service_role;
ALTER TABLE public.coin_wallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own wallet" ON public.coin_wallets FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.coin_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  delta integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('grant','purchase','spend','refund')),
  action text,
  ref text,
  refunded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX coin_ledger_purchase_ref ON public.coin_ledger (ref) WHERE kind = 'purchase';
CREATE INDEX coin_ledger_user ON public.coin_ledger (user_id, created_at DESC);
GRANT SELECT ON public.coin_ledger TO authenticated;
GRANT ALL ON public.coin_ledger TO service_role;
ALTER TABLE public.coin_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own ledger" ON public.coin_ledger FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.credit_coins(_user uuid, _amount integer, _kind text, _ref text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b integer;
BEGIN
  IF _amount <= 0 OR _kind NOT IN ('grant','purchase') THEN RAISE EXCEPTION 'invalid credit'; END IF;
  IF _kind = 'purchase' AND EXISTS (SELECT 1 FROM coin_ledger WHERE kind='purchase' AND ref=_ref) THEN
    SELECT balance INTO b FROM coin_wallets WHERE user_id=_user; RETURN coalesce(b,0);
  END IF;
  INSERT INTO coin_ledger (user_id, delta, kind, ref) VALUES (_user, _amount, _kind, _ref);
  INSERT INTO coin_wallets (user_id, balance) VALUES (_user, _amount)
    ON CONFLICT (user_id) DO UPDATE SET balance = coin_wallets.balance + _amount, updated_at = now()
    RETURNING balance INTO b;
  RETURN b;
END $$;

-- Returns ledger id, or null when the balance is too low.
CREATE OR REPLACE FUNCTION public.spend_coins(_user uuid, _action text, _ref text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c integer; lid uuid;
BEGIN
  SELECT coins INTO c FROM coin_prices WHERE action=_action;
  IF c IS NULL THEN RAISE EXCEPTION 'unknown action'; END IF;
  UPDATE coin_wallets SET balance = balance - c, updated_at = now() WHERE user_id=_user AND balance >= c;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO coin_ledger (user_id, delta, kind, action, ref) VALUES (_user, -c, 'spend', _action, _ref) RETURNING id INTO lid;
  RETURN lid;
END $$;

CREATE OR REPLACE FUNCTION public.refund_coins(_ledger uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r coin_ledger;
BEGIN
  UPDATE coin_ledger SET refunded = true WHERE id=_ledger AND kind='spend' AND refunded = false RETURNING * INTO r;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO coin_ledger (user_id, delta, kind, action, ref) VALUES (r.user_id, -r.delta, 'refund', r.action, r.id::text);
  UPDATE coin_wallets SET balance = balance - r.delta, updated_at = now() WHERE user_id = r.user_id;
END $$;

REVOKE ALL ON FUNCTION public.credit_coins(uuid,integer,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.spend_coins(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_coins(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_coins(uuid,integer,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.spend_coins(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_coins(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.redeem_invite(_code text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); g integer;
BEGIN
  IF uid IS NULL THEN RETURN 'signed_out'; END IF;
  IF EXISTS (SELECT 1 FROM beta_members WHERE user_id = uid) THEN RETURN 'ok'; END IF;
  UPDATE invite_codes SET used_by = uid, used_at = now()
    WHERE code = upper(trim(_code)) AND used_by IS NULL AND NOT revoked;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;
  INSERT INTO beta_members (user_id, invite_code) VALUES (uid, upper(trim(_code)));
  SELECT coins INTO g FROM coin_prices WHERE action='welcome';
  IF coalesce(g,0) > 0 THEN PERFORM credit_coins(uid, g, 'grant', 'welcome'); END IF;
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.redeem_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_invite(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_invites(_count integer, _note text)
RETURNS SETOF text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i integer; c text;
BEGIN
  IF NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR i IN 1..least(greatest(_count,1),100) LOOP
    c := 'EK-' || upper(substr(encode(gen_random_bytes(6),'hex'),1,4)) || '-' || upper(substr(encode(gen_random_bytes(6),'hex'),1,4));
    INSERT INTO invite_codes (code, note, created_by) VALUES (c, coalesce(_note,''), auth.uid());
    RETURN NEXT c;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.admin_revoke_invite(_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE invite_codes SET revoked = true WHERE code = _code AND used_by IS NULL;
END $$;

CREATE OR REPLACE FUNCTION public.admin_grant_coins(_email text, _amount integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE uid uuid;
BEGIN
  IF NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT id INTO uid FROM auth.users WHERE lower(email) = lower(trim(_email));
  IF uid IS NULL THEN RAISE EXCEPTION 'No account with that email'; END IF;
  RETURN credit_coins(uid, _amount, 'grant', 'admin:' || auth.uid()::text);
END $$;
REVOKE ALL ON FUNCTION public.admin_create_invites(integer,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_revoke_invite(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_grant_coins(text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_invites(integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_coins(text,integer) TO authenticated;