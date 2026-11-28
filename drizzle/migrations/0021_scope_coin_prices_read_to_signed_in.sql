DROP POLICY IF EXISTS "signed-in users read prices" ON public.coin_prices;
CREATE POLICY "signed-in users read prices" ON public.coin_prices FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);