CREATE OR REPLACE FUNCTION public.enforce_plan_limits()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
      IF cnt >= (CASE t WHEN 0 THEN 0 WHEN 1 THEN 5 WHEN 2 THEN 10 ELSE 25 END) THEN RAISE EXCEPTION 'PLAN_LIMIT: Your plan''s editor limit is reached. Upgrade for more editors.'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.create_project_invite(_project uuid, _role text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE c text; owner uuid; t int; cnt int;
BEGIN
  SELECT owner_id INTO owner FROM projects WHERE id = _project;
  IF owner IS NULL OR owner <> auth.uid() THEN RAISE EXCEPTION 'Only the world owner can invite people'; END IF;
  IF _role NOT IN ('editor','viewer') THEN RAISE EXCEPTION 'Invalid role'; END IF;
  t := user_tier(owner);
  SELECT count(*) INTO cnt FROM project_members WHERE project_id = _project AND user_id <> owner;
  IF cnt >= (CASE t WHEN 0 THEN 0 WHEN 1 THEN 5 WHEN 2 THEN 10 ELSE 25 END) THEN
    RAISE EXCEPTION 'PLAN_LIMIT: Your plan''s collaborator limit is reached. Upgrade for more.';
  END IF;
  INSERT INTO project_invites (project_id, role, created_by) VALUES (_project, _role, auth.uid()) RETURNING code INTO c;
  RETURN c;
END $function$;