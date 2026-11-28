DROP POLICY IF EXISTS "signed-in users read prices" ON public.coin_prices;
CREATE POLICY "admins read prices" ON public.coin_prices FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE OR REPLACE FUNCTION public.list_coin_prices()
RETURNS TABLE(action text, label text, coins integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT action, label, coins FROM public.coin_prices WHERE auth.uid() IS NOT NULL ORDER BY coins
$$;
REVOKE ALL ON FUNCTION public.list_coin_prices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_coin_prices() TO authenticated;