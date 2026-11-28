CREATE OR REPLACE FUNCTION public.world_overview_counts(project_ids uuid[])
RETURNS TABLE(project_id uuid, lore_count bigint, chapter_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT p.id,
    COALESCE(l.total, 0)::bigint,
    COALESCE(c.total, 0)::bigint
  FROM public.projects p
  LEFT JOIN (SELECT e.project_id, count(*) AS total FROM public.lore_entries e WHERE e.project_id = ANY(project_ids) GROUP BY e.project_id) l ON l.project_id = p.id
  LEFT JOIN (SELECT ch.project_id, count(*) AS total FROM public.chapters ch WHERE ch.project_id = ANY(project_ids) GROUP BY ch.project_id) c ON c.project_id = p.id
  WHERE p.id = ANY(project_ids);
$$;
REVOKE ALL ON FUNCTION public.world_overview_counts(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.world_overview_counts(uuid[]) TO authenticated;