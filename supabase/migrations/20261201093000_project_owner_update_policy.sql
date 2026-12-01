-- World rename hardening (optional; the existing policy already lets owners and editors update).
-- "editors update projects" only checks project_members. If an owner's membership row is ever
-- missing (legacy/imported data), their UPDATE is silently filtered to 0 rows by RLS.
-- Owners may now always update their own world; editors keep access; ownership stays immutable
-- via the existing projects_owner_immutable trigger. WITH CHECK is explicit.
DROP POLICY IF EXISTS "editors update projects" ON public.projects;
CREATE POLICY "editors update projects" ON public.projects
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR public.can_edit_project(id))
  WITH CHECK (owner_id = auth.uid() OR public.can_edit_project(id));

-- Restore any missing owner membership rows so every members-based policy works for owners.
INSERT INTO public.project_members (project_id, user_id, role)
SELECT p.id, p.owner_id, 'owner' FROM public.projects p
WHERE NOT EXISTS (SELECT 1 FROM public.project_members m WHERE m.project_id = p.id AND m.user_id = p.owner_id)
ON CONFLICT (project_id, user_id) DO NOTHING;
