CREATE OR REPLACE FUNCTION public.chapter_word_count()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE a integer; b integer;
BEGIN
  SELECT count(*) INTO a FROM regexp_matches(coalesce(NEW.content_text, ''), '[[:alnum:]][[:alnum:]''’-]*', 'g');
  SELECT count(*) INTO b FROM regexp_matches(coalesce((SELECT string_agg(v #>> '{}', ' ') FROM jsonb_path_query(coalesce(NEW.content, 'null'::jsonb), 'strict $.**.text') v), ''), '[[:alnum:]][[:alnum:]''’-]*', 'g');
  NEW.word_count := greatest(a, b);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS chapters_a_word_count ON public.chapters;
CREATE TRIGGER chapters_a_word_count BEFORE INSERT OR UPDATE ON public.chapters
FOR EACH ROW EXECUTE FUNCTION public.chapter_word_count();