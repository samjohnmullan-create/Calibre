DROP POLICY IF EXISTS "anyone signed in reads prices" ON public.coin_prices;
CREATE POLICY "beta members read prices" ON public.coin_prices FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.beta_members m WHERE m.user_id = auth.uid()) OR public.has_role(auth.uid(),'admin'));