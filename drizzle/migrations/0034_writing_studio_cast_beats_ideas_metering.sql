CREATE TABLE public.chapter_cast (id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade, chapter_id uuid not null references public.chapters(id) on delete cascade, lore_entry_id uuid not null references public.lore_entries(id) on delete cascade, role text not null default 'featured' check(role='featured'), sort_order integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(chapter_id,lore_entry_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.chapter_cast TO authenticated; GRANT ALL ON public.chapter_cast TO service_role;
ALTER TABLE public.chapter_cast ENABLE ROW LEVEL SECURITY;
CREATE POLICY cast_read ON public.chapter_cast FOR SELECT TO authenticated USING(public.is_project_member(project_id) AND EXISTS(SELECT 1 FROM public.lore_entries l WHERE l.id=lore_entry_id));
CREATE POLICY cast_add ON public.chapter_cast FOR INSERT TO authenticated WITH CHECK(public.can_edit_project(project_id));
CREATE POLICY cast_edit ON public.chapter_cast FOR UPDATE TO authenticated USING(public.can_edit_project(project_id)) WITH CHECK(public.can_edit_project(project_id));
CREATE POLICY cast_remove ON public.chapter_cast FOR DELETE TO authenticated USING(public.can_edit_project(project_id));
CREATE TABLE public.chapter_beats (id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade, chapter_id uuid not null references public.chapters(id) on delete cascade, sort_order integer not null default 0, text text not null check(length(text)<=4000), note text not null default '' check(length(note)<=8000), done boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.chapter_beats TO authenticated; GRANT ALL ON public.chapter_beats TO service_role;
ALTER TABLE public.chapter_beats ENABLE ROW LEVEL SECURITY;
CREATE POLICY beats_read ON public.chapter_beats FOR SELECT TO authenticated USING(public.is_project_member(project_id));
CREATE POLICY beats_add ON public.chapter_beats FOR INSERT TO authenticated WITH CHECK(public.can_edit_project(project_id));
CREATE POLICY beats_edit ON public.chapter_beats FOR UPDATE TO authenticated USING(public.can_edit_project(project_id)) WITH CHECK(public.can_edit_project(project_id));
CREATE POLICY beats_remove ON public.chapter_beats FOR DELETE TO authenticated USING(public.can_edit_project(project_id));
CREATE TABLE public.story_ideas (id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade, manuscript_id uuid not null references public.manuscripts(id) on delete cascade, chapter_id uuid references public.chapters(id) on delete set null, text text not null check(length(text)<=8000), used boolean not null default false, sort_order integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.story_ideas TO authenticated; GRANT ALL ON public.story_ideas TO service_role;
ALTER TABLE public.story_ideas ENABLE ROW LEVEL SECURITY;
CREATE POLICY ideas_read ON public.story_ideas FOR SELECT TO authenticated USING(public.is_project_member(project_id));
CREATE POLICY ideas_add ON public.story_ideas FOR INSERT TO authenticated WITH CHECK(public.can_edit_project(project_id));
CREATE POLICY ideas_edit ON public.story_ideas FOR UPDATE TO authenticated USING(public.can_edit_project(project_id)) WITH CHECK(public.can_edit_project(project_id));
CREATE POLICY ideas_remove ON public.story_ideas FOR DELETE TO authenticated USING(public.can_edit_project(project_id));
ALTER TABLE public.chapters ADD COLUMN recap text;
CREATE FUNCTION public.check_story_project() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
IF NEW.chapter_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.chapters c WHERE c.id=NEW.chapter_id AND c.project_id=NEW.project_id) THEN RAISE EXCEPTION 'Chapter must belong to this world'; END IF;
IF TG_TABLE_NAME='chapter_cast' THEN
 IF NOT EXISTS(SELECT 1 FROM public.lore_entries l WHERE l.id=NEW.lore_entry_id AND l.project_id=NEW.project_id AND l.type='character') THEN RAISE EXCEPTION 'Cast must be a character in this world'; END IF;
ELSIF TG_TABLE_NAME='story_ideas' THEN
 IF NOT EXISTS(SELECT 1 FROM public.manuscripts m WHERE m.id=NEW.manuscript_id AND m.project_id=NEW.project_id) THEN RAISE EXCEPTION 'Book must belong to this world'; END IF;
 IF NEW.chapter_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.chapters c WHERE c.id=NEW.chapter_id AND c.manuscript_id=NEW.manuscript_id) THEN RAISE EXCEPTION 'Chapter must belong to this book'; END IF;
END IF; RETURN NEW; END $$;
CREATE TRIGGER cast_project BEFORE INSERT OR UPDATE ON public.chapter_cast FOR EACH ROW EXECUTE FUNCTION public.check_story_project();
CREATE TRIGGER beats_project BEFORE INSERT OR UPDATE ON public.chapter_beats FOR EACH ROW EXECUTE FUNCTION public.check_story_project();
CREATE TRIGGER ideas_project BEFORE INSERT OR UPDATE ON public.story_ideas FOR EACH ROW EXECUTE FUNCTION public.check_story_project();
CREATE TRIGGER cast_updated BEFORE UPDATE ON public.chapter_cast FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER beats_updated BEFORE UPDATE ON public.chapter_beats FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER ideas_updated BEFORE UPDATE ON public.story_ideas FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE INDEX chapter_cast_chapter ON public.chapter_cast(chapter_id); CREATE INDEX chapter_beats_chapter ON public.chapter_beats(chapter_id,sort_order); CREATE INDEX story_ideas_book ON public.story_ideas(manuscript_id,chapter_id);
CREATE TABLE public.story_coin_holds (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade, project_id uuid not null references public.projects(id) on delete cascade, chapter_id uuid not null references public.chapters(id) on delete cascade, maximum integer not null check(maximum>0 AND maximum<=2000), actual integer, spent_plan integer not null default 0, plan_granted_at timestamptz, exempt boolean not null default false, ledger_id uuid references public.coin_ledger(id), mode text not null check(mode IN('lite','thinking')), status text not null default 'pending' check(status IN('pending','running','stop_requested','settled')), output_text text not null default '', input_tokens integer not null default 0, output_tokens integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
GRANT SELECT ON public.story_coin_holds TO authenticated; GRANT ALL ON public.story_coin_holds TO service_role;
ALTER TABLE public.story_coin_holds ENABLE ROW LEVEL SECURITY;
CREATE POLICY hold_read ON public.story_coin_holds FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
CREATE INDEX story_holds_user ON public.story_coin_holds(user_id,status);
CREATE FUNCTION public.hold_story_coins(_user uuid,_project uuid,_chapter uuid,_maximum integer,_mode text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE hid uuid; lid uuid; pb integer; pg timestamptz; ex boolean; BEGIN
IF _maximum<1 OR _maximum>2000 OR _mode NOT IN('lite','thinking') THEN RAISE EXCEPTION 'Invalid writing quote'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.project_members WHERE project_id=_project AND user_id=_user AND role IN('owner','editor')) OR NOT EXISTS(SELECT 1 FROM public.chapters WHERE id=_chapter AND project_id=_project) THEN RAISE EXCEPTION 'Writing access denied'; END IF;
PERFORM 1 FROM public.coin_wallets WHERE user_id=_user FOR UPDATE;
IF EXISTS(SELECT 1 FROM public.story_coin_holds WHERE user_id=_user AND status<>'settled') THEN RAISE EXCEPTION 'Finish or stop your current writing request first'; END IF;
ex:=EXISTS(SELECT 1 FROM public.unlimited_coin_accounts WHERE user_id=_user);
IF NOT ex THEN
 SELECT least(plan_balance,_maximum),plan_granted_at INTO pb,pg FROM public.coin_wallets WHERE user_id=_user AND balance>=_maximum;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.coin_wallets SET balance=balance-_maximum,plan_balance=greatest(0,plan_balance-_maximum),updated_at=now() WHERE user_id=_user;
 INSERT INTO public.coin_ledger(user_id,delta,kind,action,ref) VALUES(_user,-_maximum,'spend','writing_metered',_chapter::text) RETURNING id INTO lid;
END IF;
INSERT INTO public.story_coin_holds(user_id,project_id,chapter_id,maximum,spent_plan,plan_granted_at,exempt,ledger_id,mode) VALUES(_user,_project,_chapter,_maximum,coalesce(pb,0),pg,ex,lid,_mode) RETURNING id INTO hid; RETURN hid; END $$;
REVOKE ALL ON FUNCTION public.hold_story_coins(uuid,uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.hold_story_coins(uuid,uuid,uuid,integer,text) TO service_role;
CREATE FUNCTION public.settle_story_coins(_hold uuid,_actual integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE h public.story_coin_holds; refund integer; BEGIN
SELECT * INTO h FROM public.story_coin_holds WHERE id=_hold FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Writing hold not found'; END IF;
IF h.status='settled' THEN RETURN h.actual; END IF;
IF _actual<0 OR _actual>h.maximum THEN RAISE EXCEPTION 'Invalid writing settlement'; END IF;
refund:=h.maximum-_actual;
IF NOT h.exempt AND refund>0 THEN
 UPDATE public.coin_wallets SET balance=balance+refund,plan_balance=plan_balance+CASE WHEN plan_granted_at IS NOT DISTINCT FROM h.plan_granted_at THEN greatest(0,h.spent_plan-_actual) ELSE 0 END,updated_at=now() WHERE user_id=h.user_id;
 INSERT INTO public.coin_ledger(user_id,delta,kind,action,ref) VALUES(h.user_id,refund,'refund','writing_metered',h.id::text);
END IF;
IF h.ledger_id IS NOT NULL THEN UPDATE public.coin_ledger SET refunded=true WHERE id=h.ledger_id; END IF;
UPDATE public.story_coin_holds SET status='settled',actual=CASE WHEN h.exempt THEN 0 ELSE _actual END,updated_at=now() WHERE id=_hold;
RETURN CASE WHEN h.exempt THEN 0 ELSE _actual END; END $$;
REVOKE ALL ON FUNCTION public.settle_story_coins(uuid,integer) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.settle_story_coins(uuid,integer) TO service_role;
CREATE TABLE public.story_ai_access (project_id uuid not null references public.projects(id) on delete cascade, model text not null, status integer not null, reason text not null, primary key(project_id,model));
GRANT ALL ON public.story_ai_access TO service_role; ALTER TABLE public.story_ai_access ENABLE ROW LEVEL SECURITY;