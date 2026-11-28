DROP POLICY IF EXISTS "beta members read prices" ON public.coin_prices;
CREATE POLICY "signed-in users read prices" ON public.coin_prices FOR SELECT TO authenticated USING (true);
GRANT SELECT ON public.coin_prices TO authenticated;