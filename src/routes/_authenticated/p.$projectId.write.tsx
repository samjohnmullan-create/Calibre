import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { loreIndexQuery } from "@/lib/ek/api";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { JSONContent, Editor } from "@tiptap/react";
import { BookOpen, Plus, ChevronUp, ChevronDown, Trash2, Maximize2, Minimize2, Check, Loader2, AlertCircle, PanelRightClose, PanelRightOpen, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useLoreIndex } from "@/lib/ek/api";
import { useProjectChronology } from "@/lib/ek/use-project-chronology";
import { ChapterDateField } from "@/components/ek/write/ChapterDateField";
import { typeDef } from "@/lib/ek/lore-types";
import { WRITING_STATUSES, statusLabel, wordCount, readingMinutes, goalProgress, moveItem } from "@/lib/ek/writing";
import { serializeChapterWrite, waitForChapterWrites } from "@/lib/ek/chapter-save";
import { chapterRecoveryKey, readRecovery, writeRecovery, clearRecovery, type RecoveryCopy } from "@/lib/ek/chapter-recovery";
import { selectedPassage, type ScenePassage } from "@/components/ek/write/selected-passage";
import { LoreEditor, extractMentions, extractText } from "@/components/ek/LoreEditor";
import { StoryDevelopment } from "@/components/ek/write/StoryDevelopment";
import { BookWorkshop } from "@/components/ek/write/BookWorkshop";
import { ManuscriptPlanner } from "@/components/ek/write/ManuscriptPlanner";
import { StoryWorkbench } from "@/components/ek/write/StoryWorkbench";
import { ChapterCast, ChapterBeats, ChapterTokens } from "@/components/ek/write/StoryNotes";
import { useStudioPanels, type StudioPanels } from "@/components/ek/write/useStudioPanels";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useFieldGuide } from "@/components/ek/FieldGuide";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ek/write/WritingFields";
import { WritingLore, Textarea } from "@/components/ek/write/WritingFields";
import { readableWriting } from "@/lib/ek/writing-links";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Manuscript = Tables<"manuscripts">;
type Chapter = Tables<"chapters">;
type ChapterMeta = Omit<Chapter, "content" | "content_text">;

export const Route = createFileRoute("/_authenticated/p/$projectId/write")({
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(loreIndexQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { book?: string; chapter?: string } => ({ book: typeof s.book === "string" ? s.book : undefined, chapter: typeof s.chapter === "string" ? s.chapter : undefined }),
  head: () => ({ meta: [{ title: "Writing Studio — Forge & Ink" }, { name: "description", content: "Write books chapter by chapter with your world's lore docked beside the page." }, { property: "og:title", content: "Writing Studio — Forge & Ink" }, { property: "og:description", content: "Books, chapters and a live lore docket connected to your Forge & Ink world." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Studio,
});

const NONE = "__none";
const msKey = (p: string) => ["manuscripts", p] as const;
const chKey = (m: string) => ["chapters", m] as const;

function Studio() {
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const qc = useQueryClient();
  const { data: lore = [] } = useLoreIndex(projectId);
  const { data: books = [], isLoading, isError: booksError, refetch: reloadBooks } = useQuery({ queryKey: msKey(projectId), queryFn: async () => {
    const { data, error } = await supabase.from("manuscripts").select("*").eq("project_id", projectId).order("sort_order").order("created_at"); if (error) throw error; return data; } });
  const book = books.find((b) => b.id === search.book) ?? books[0] ?? null;
  const { data: chapters = [], isLoading: chaptersLoading, isError: chaptersError, refetch: reloadChapters } = useQuery({ queryKey: chKey(book?.id ?? "none"), enabled: !!book, queryFn: async () => {
    if (!book) return [];
    const { data, error } = await supabase.from("chapters").select("id,project_id,manuscript_id,title,summary,word_count,status,sort_order,pov_character_id,location_id,year,year_realm_id,mentions,created_at,updated_at,recap").eq("manuscript_id", book.id).eq("project_id",projectId).order("sort_order").order("created_at"); if (error) throw error; return data as ChapterMeta[]; } });
  const chapter = chapters.find((c) => c.id === search.chapter) ?? chapters[0] ?? null;
  const guide = useFieldGuide();
  const [mode, setMode] = useState<"write" | "outline" | "dump" | "style" | "development">("write");
  const [zen, setZen] = useState(false);
  const [panels, setPanels] = useStudioPanels();
  const [chapterSheet, setChapterSheet] = useState(false);
  const docket = panels.dock;
  const go = (b?: string, c?: string) => navigate({ search: { book: b, chapter: c } });

  async function newBook() {
    const { data, error } = await supabase.from("manuscripts").insert({ project_id: projectId, title: "Untitled book", sort_order: books.length }).select().single();
    if (error) return toast.error(error.message);
    await qc.invalidateQueries({ queryKey: msKey(projectId) }); go(data.id);
  }
  async function newChapter() {
    if (!book) return;
    const { data, error } = await supabase.from("chapters").insert({ project_id: projectId, manuscript_id: book.id, title: `Chapter ${chapters.length + 1}`, sort_order: chapters.length, pov_character_id: chapter?.pov_character_id ?? null, location_id: chapter?.location_id ?? null, year: chapter?.year ?? null, year_realm_id: chapter?.year_realm_id ?? null }).select("id").single();
    if (error) return toast.error(error.message);
    await qc.invalidateQueries({ queryKey: chKey(book.id) }); setMode("write"); go(book.id, data.id);
  }
  async function move(id: string, dir: -1 | 1) {
    if (!book) return;
    const next = moveItem(chapters, id, dir); if (next === chapters) return;
    qc.setQueryData(chKey(book.id), next.map((c, i) => ({ ...c, sort_order: i })));
    const res = await Promise.all(next.map((c, i) => c.sort_order === i ? null : supabase.from("chapters").update({ sort_order: i }).eq("id", c.id)));
    const err = res.find((r) => r?.error); if (err?.error) toast.error(err.error.message);
    qc.invalidateQueries({ queryKey: chKey(book.id) });
  }
  async function patchBook(p: Partial<Manuscript>) {
    if (!book) return;
    qc.setQueryData<Manuscript[]>(msKey(projectId), (l) => l?.map((b) => b.id === book.id ? { ...b, ...p } : b));
    const { error } = await supabase.from("manuscripts").update(p).eq("id", book.id); if (error) toast.error(error.message);
  }
  async function deleteBook() {
    if (!book) return;
    const { error } = await supabase.from("manuscripts").delete().eq("id", book.id); if (error) return toast.error(error.message);
    await qc.invalidateQueries({ queryKey: msKey(projectId) }); go();
  }

  const total = chapters.reduce((n, c) => n + c.word_count, 0);
  const prog = goalProgress(total, book?.target_word_count);

  if (isLoading) return <div role="status" className="p-10 text-sm text-muted-foreground">Loading books…</div>;
  if (booksError && !books.length) return (
    <div role="alert" className="mx-auto max-w-lg space-y-3 p-6">
      <h1 className="font-display text-2xl">Could not load your books</h1>
      <p className="text-sm text-muted-foreground">Your manuscripts may still be saved. Check your connection and try again.</p>
      <Button variant="outline" onClick={() => void reloadBooks()}>Retry</Button>
    </div>
  );
  if (book && (chaptersLoading || (chaptersError && !chapters.length))) return (
    <div className="mx-auto max-w-lg space-y-3 p-6" role={chaptersError ? "alert" : "status"}>
      <h1 className="font-display text-2xl">{chaptersError ? "Could not load chapters" : "Loading chapters…"}</h1>
      {chaptersError && <><p className="text-sm text-muted-foreground">Your chapters may still be saved. Try again before creating or editing chapters.</p><Button variant="outline" onClick={() => void reloadChapters()}>Retry</Button></>}
    </div>
  );
  if (!book) return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center">
      <BookOpen className="mx-auto h-10 w-10 text-primary" />
      <h1 className="mt-4 font-display text-4xl">Writing Studio</h1>
      <p className="mt-3 text-muted-foreground">Write your books chapter by chapter, with characters, places and history from your world docked beside the page.</p>
      <ol className="mt-8 space-y-3 text-left text-sm">
        {["Start a book, then add and reorder chapters as your story grows.", "Set each chapter's point of view, setting and in-world year — the lore docket shows them beside the page.", "Type @ to bring in a character or place, and set a word goal to track progress."].map((t, i) => (
          <li key={t} className="flex gap-3 rounded-lg border bg-card/60 p-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-primary/50 font-display text-xs text-primary">{i + 1}</span>{t}</li>))}
      </ol>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={newBook}><Plus />Start a book</Button>
        <Button variant="ghost" onClick={() => guide.open("write")}><BookOpen />Read the guide</Button>
      </div>
    </div>
  );

  const chapterNav = (
    <nav aria-label="Books and chapters" className="border-b p-4 lg:border-b-0 lg:border-r">
        <Select value={book.id} onValueChange={(v) => v === "__new" ? void newBook() : go(v)}>
          <SelectTrigger aria-label="Book"><SelectValue /></SelectTrigger>
          <SelectContent>{books.map((b) => <SelectItem key={b.id} value={b.id}>{readableWriting(b.title)}</SelectItem>)}<SelectItem value="__new">+ New book</SelectItem></SelectContent>
        </Select>
        <Input aria-label="Book title" className="mt-3 font-display text-lg" value={book.title} onValueChange={value => patchBook({ title: value })} />
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <span>{total.toLocaleString()} words</span><span>·</span>
          <label className="inline-flex items-center gap-1">goal <input aria-label="Word goal" inputMode="numeric" className="w-20 rounded border bg-transparent px-1 py-0.5" value={book.target_word_count ?? ""} placeholder="—" onChange={(e) => patchBook({ target_word_count: e.target.value ? Number(e.target.value.replace(/\D/g, "")) || null : null })} /></label>
        </div>
        {prog !== null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(prog * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-primary" style={{ width: `${prog * 100}%` }} /></div>}
        <ol className="mt-5 space-y-1">
          {chapters.map((c, i) => (
            <li key={c.id} className={cn("group flex items-center gap-1 rounded-md pr-1", c.id === chapter?.id ? "bg-accent" : "hover:bg-accent/60")}>
              <Button variant="ghost" onClick={() => { setMode("write"); void go(book.id, c.id); setChapterSheet(false); }} className="block h-auto min-w-0 flex-1 px-2 py-2 text-left">
                <span className="block truncate text-sm">{readableWriting(c.title) || "Untitled"}</span>
                <span className="text-xs text-muted-foreground">{statusLabel(c.status)} · {c.word_count.toLocaleString()} words</span>
                <ChapterTokens projectId={projectId} chapterId={c.id} povId={c.pov_character_id} lore={lore} />
              </Button>
              <div className="flex flex-col">
                <Button variant="ghost" size="icon" aria-label={`Move ${readableWriting(c.title)} up`} disabled={i === 0} onClick={() => move(c.id, -1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ChevronUp className="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" aria-label={`Move ${readableWriting(c.title)} down`} disabled={i === chapters.length - 1} onClick={() => move(c.id, 1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ChevronDown className="h-3.5 w-3.5" /></Button>
              </div>
            </li>))}
        </ol>
        <Button variant="outline" size="sm" className="mt-3 w-full" onClick={newChapter}><Plus />New chapter</Button>
        <AlertDialog>
          <AlertDialogTrigger asChild><Button variant="ghost" size="sm" className="mt-6 text-destructive"><Trash2 />Delete book</Button></AlertDialogTrigger>
          <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete “{readableWriting(book.title)}”?</AlertDialogTitle><AlertDialogDescription>All {chapters.length} chapters are removed. Your lore is not affected. This can't be undone.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={deleteBook}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
        </AlertDialog>
    </nav>
  );
  return <WritingLore.Provider value={{projectId,entries:lore}}><div>
    <div className="flex min-w-0 items-center gap-2 border-b bg-background px-3 py-2 sm:px-4">
      <Button variant="ghost" size="icon" className="hidden 2xl:inline-flex" title={panels.chapters ? "Collapse chapters" : "Open chapters"} aria-label={panels.chapters ? "Collapse chapters" : "Open chapters"} onClick={() => setPanels({ chapters: !panels.chapters })}>{panels.chapters ? <PanelLeftClose /> : <PanelLeftOpen />}</Button>
      <Button variant="outline" size="sm" className="h-11 shrink-0 2xl:hidden" onClick={() => setChapterSheet(true)}><BookOpen />Chapters</Button>
      <span className="min-w-0 flex-1 truncate font-display text-base sm:text-lg">{readableWriting(book.title)}</span>
      <Button variant="ghost" size="icon" className="hidden xl:inline-flex" title={docket ? "Hide desk" : "Open desk"} aria-label={docket ? "Hide desk" : "Open desk"} onClick={() => setPanels({ dock: !docket })}>{docket ? <PanelRightClose /> : <PanelRightOpen />}</Button>
      <Button variant="ghost" size="icon" title={zen ? "Leave focus mode" : "Focus mode"} aria-label={zen ? "Leave focus mode" : "Focus mode"} onClick={() => setZen(!zen)}>{zen ? <Minimize2 /> : <Maximize2 />}</Button>
    </div>
    <div className={cn("grid min-w-0", !zen && panels.chapters ? "2xl:grid-cols-[230px_minmax(0,1fr)]" : "grid-cols-1")}>
      {!zen && panels.chapters && <div className="hidden 2xl:block">{chapterNav}</div>}
      <main className="min-w-0">
        {!zen && <nav aria-label="Manuscript workflow" className="flex min-w-0 gap-1 overflow-x-auto border-b px-3 py-2 sm:gap-2 sm:px-4">
          {(["dump", "style", "outline", "development", "write"] as const).map(view => <Button key={view} size="sm" className="min-h-11 shrink-0" variant={mode === view ? "secondary" : "ghost"} aria-pressed={mode === view} onClick={() => setMode(view)}>
            {{ dump: "Mind dump", style: "Genre & voice", outline: "Outline", development: "Development", write: "Write" }[view]}
          </Button>)}
        </nav>}
        <div hidden={mode !== "style" || zen}><BookWorkshop key={book.id} bookId={book.id} projectId={projectId} chapters={chapters}/></div>
        {mode==="development"&&!zen&&<StoryDevelopment key={book.id} projectId={projectId} bookId={book.id} title={book.title} chapters={chapters}/>}
        <div hidden={mode === "write" || mode === "style" || mode === "development" || zen}>
          <ManuscriptPlanner key={book.id} bookId={book.id} projectId={projectId} chapters={chapters} mode={mode === "dump" ? "dump" : "outline"}
            openChapter={id => { void go(book.id, id); setMode("write"); }} moveChapter={move} />
        </div>
        {(mode === "write" || zen) && <>
        {chapter ? <ChapterEditor key={chapter.id} projectId={projectId} meta={chapter} lore={lore} chapters={chapters} panels={panels} setPanels={setPanels} zen={zen} docket={docket}
          onDeleted={() => go(book.id)} />
          : <div className="py-20 text-center"><p className="text-muted-foreground">This book has no chapters yet.</p><Button className="mt-4" onClick={newChapter}><Plus />Write the first chapter</Button></div>}
        </>}
      </main>
    </div>
    <Sheet open={chapterSheet} onOpenChange={setChapterSheet}><SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-2xl px-3 pb-[max(1rem,env(safe-area-inset-bottom))]"><SheetTitle>Books and chapters</SheetTitle><SheetDescription className="sr-only">Choose a chapter or start another</SheetDescription>{chapterNav}</SheetContent></Sheet>
  </div></WritingLore.Provider>;
}

type Draft = Pick<Chapter, "title" | "summary" | "status" | "pov_character_id" | "location_id" | "year"> & { year_realm_id?: string | null; content: JSONContent | null };

function isRecoveryDraft(value: unknown): value is Draft {
  if (!value || typeof value !== "object") return false;
  const d = value as Partial<Draft>;
  const nullableText = (v: unknown) => v === null || typeof v === "string";
  return typeof d.title === "string" && nullableText(d.summary) &&
    typeof d.status === "string" && WRITING_STATUSES.some(s => s.id === d.status) &&
    nullableText(d.pov_character_id) && nullableText(d.location_id) && (d.year_realm_id === undefined || nullableText(d.year_realm_id)) &&
    (d.year === null || (typeof d.year === "number" && Number.isInteger(d.year))) &&
    (d.content === null || (typeof d.content === "object" && d.content?.type === "doc"));
}

function ChapterEditor({ projectId, meta, lore, chapters, panels, setPanels, zen, docket, onDeleted }: {
  projectId: string; meta: ChapterMeta; lore: ReturnType<typeof useLoreIndex>["data"] & object; chapters: ChapterMeta[]; panels: StudioPanels; setPanels: (p: Partial<StudioPanels>) => void; zen: boolean; docket: boolean; onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [passage,setPassage] = useState<ScenePassage | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const { data: full, error: loadError, isFetching: loadingBody, refetch } = useQuery({ queryKey: ["chapterBody", meta.id], staleTime: 0, queryFn: async () => {
    // Reopening a chapter must not hydrate from a snapshot older than a pending write.
    await waitForChapterWrites(meta.id);
    const { data, error } = await supabase.from("chapters").select("title,summary,status,pov_character_id,location_id,year,year_realm_id,content,content_text").eq("id", meta.id).single(); if (error) throw error; return data; } });
  const chronology=useProjectChronology(projectId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const latest = useRef<Draft | null>(null);
  const lastSaved = useRef<Draft | null>(null);
  const recoveryKey = useRef<string | null>(null);
  const copyId = useRef<string | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryCopy<Draft> | null>(null);
  const [locallyProtected, setLocallyProtected] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const owner = data.session?.user.id;
      if (owner) {
        recoveryKey.current = chapterRecoveryKey(owner, projectId, meta.id);
        try { setRecovery(readRecovery(window.localStorage, recoveryKey.current, isRecoveryDraft)); } catch { /* blocked storage */ }
      }
    }).catch(() => { /* database save still available */ }).finally(() => { if (active) setRecoveryReady(true); });
    return () => { active = false; };
  }, [projectId, meta.id]);

  function protect(next: Draft) {
    const key = recoveryKey.current;
    if (!key) { setLocallyProtected(false); return; }
    try {
      const id = crypto.randomUUID();
      const ok = writeRecovery(window.localStorage, key, { version: 1, id, savedAt: Date.now(), draft: next });
      if (ok) copyId.current = id;
      setLocallyProtected(ok);
    } catch { setLocallyProtected(false); }
  }

  function resolveRecovery(restore: boolean) {
    if (!recovery) return;
    if (restore) {
      latest.current = recovery.draft;
      setDraft(recovery.draft);
      copyId.current = recovery.id;
      setLocallyProtected(true);
      // The author must review and explicitly save (or make an edit).
      // Merely reopening this chapter never overwrites server content.
      setStatus("dirty");
    } else if (recoveryKey.current) {
      let cleared = false;
      try { cleared = clearRecovery(window.localStorage, recoveryKey.current, recovery.id); } catch { /* blocked storage */ }
      if (!cleared) { toast.error("Recovery copy changed or could not be removed. Reopen this chapter to check it."); return; }
    }
    setRecovery(null);
  }
  const pending = useRef<{ snapshot: Draft; result: Promise<boolean> } | null>(null);
  const mounted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const words = useMemo(() => wordCount(extractText(draft?.content, Number.MAX_SAFE_INTEGER)), [draft?.content]);

  useEffect(() => {
    if (!recoveryReady || !full || loadingBody || latest.current) return;
    const initial: Draft = { title: full.title, summary: full.summary, status: full.status, pov_character_id: full.pov_character_id, location_id: full.location_id, year: full.year, year_realm_id: full.year_realm_id, content: (full.content as JSONContent) ?? null };
    latest.current = initial;
    lastSaved.current = initial;
    setDraft(initial);
  }, [full, loadingBody, recoveryReady]);

  function update(p: Partial<Draft>) {
    if (!latest.current) return;
    // Capture edits synchronously so a same-tick navigation or generation
    // request cannot save the previous React render's draft.
    const next = { ...latest.current, ...p };
    latest.current = next;
    setDraft(next);
    setStatus("dirty");
    protect(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void save(); }, 800);
  }

  function save(): Promise<boolean> {
    clearTimeout(timer.current);
    timer.current = undefined;
    const snapshot = latest.current;
    if (!snapshot) return Promise.resolve(false);
    if (pending.current?.snapshot === snapshot) return pending.current.result;
    if (lastSaved.current === snapshot) return Promise.resolve(true);
    if (mounted.current) setStatus("saving");
    const localKey = recoveryKey.current;
    const savedCopyId = copyId.current;

    const result = serializeChapterWrite(meta.id, async () => {
      try {
        const text = extractText(snapshot.content, Number.MAX_SAFE_INTEGER);
        const row = { title: snapshot.title, summary: snapshot.summary, status: snapshot.status, pov_character_id: snapshot.pov_character_id, location_id: snapshot.location_id, year: snapshot.year, year_realm_id: snapshot.year_realm_id ?? null, content: snapshot.content as never, content_text: text, word_count: wordCount(text), mentions: extractMentions(snapshot.content) };
        const { data: saved, error } = await supabase.from("chapters").update(row).eq("id", meta.id).select("id").maybeSingle();
        if (error || !saved) throw new Error(error?.message ?? "Chapter could not be saved. Check your editing access.");
        if (localKey && savedCopyId) {
          try { clearRecovery(window.localStorage, localKey, savedCopyId); } catch { /* safe to leave a copy */ }
        }
        lastSaved.current = snapshot;
        qc.setQueryData<ChapterMeta[]>(chKey(meta.manuscript_id), (l) => l?.map((c) => c.id === meta.id ? { ...c, ...row, content: undefined, content_text: undefined } as ChapterMeta : c));
        qc.setQueryData(["chapterBody", meta.id], { title: row.title, summary: row.summary, status: row.status, pov_character_id: row.pov_character_id, location_id: row.location_id, year: row.year, year_realm_id: row.year_realm_id, content: row.content, content_text: text });
        if (mounted.current && latest.current === snapshot) setStatus("saved");
        return true;
      } catch (error) {
        if (latest.current === snapshot) {
          if (mounted.current) setStatus("error");
          toast.error(error instanceof Error ? error.message : "Chapter could not be saved. Please try again.");
        }
        return false;
      }
    });
    pending.current = { snapshot, result };
    void result.then(() => {
      if (pending.current?.result === result) pending.current = null;
    });
    return result;
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) void save();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Best-effort warning for reload/tab close; normal in-app navigation flushes
  // the debounce above. Browser recovery is a second line of defence.
  useEffect(() => {
    if (status === "saved") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);
  async function remove() {
    clearTimeout(timer.current); timer.current = undefined;
    await waitForChapterWrites(meta.id);
    const { error } = await supabase.from("chapters").delete().eq("id", meta.id);
    if (error) { toast.error(error.message); void save(); return; }
    if (recoveryKey.current && copyId.current) {
      try { clearRecovery(window.localStorage, recoveryKey.current, copyId.current); } catch { /* blocked storage */ }
    }
    await qc.invalidateQueries({ queryKey: chKey(meta.manuscript_id) }); onDeleted();
  }

  if (loadError && !draft) return <div role="alert" className="p-6">This chapter could not be loaded.<Button variant="outline" onClick={() => refetch()}>Retry</Button></div>;
  if (!draft) return <div role="status" className="text-sm text-muted-foreground">Loading chapter…</div>;
  if (recovery) return (
    <section className="mx-auto max-w-xl space-y-4 rounded-lg border bg-card p-5" aria-label="Recover unfinished chapter">
      <h2 className="font-display text-2xl">Unfinished writing recovered</h2>
      <p className="text-sm text-muted-foreground">A local copy from {new Date(recovery.savedAt).toLocaleString()} is available on this device. The saved chapter may have changed since then. Restore the copy into the editor to review it before saving, or discard it and continue with the saved version.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => resolveRecovery(true)}>Review recovered draft</Button>
        <Button variant="outline" onClick={() => resolveRecovery(false)}>Discard local copy</Button>
      </div>
    </section>
  );
  const people = lore.filter((e) => typeDef(e.type).category === "People" || e.type === "species");
  const places = lore.filter((e) => typeDef(e.type).geographic);
  const Status = { saved: [Check, "Saved"], saving: [Loader2, "Saving…"], dirty: [Loader2, "Editing…"], error: [AlertCircle, "Not saved"] }[status];
  const [SIcon, sLabel] = Status as [typeof Check, string];
  return (
    <StoryWorkbench passage={passage} projectId={projectId} bookId={meta.manuscript_id} chapterId={meta.id} povId={draft.pov_character_id} locationId={draft.location_id} year={draft.year} yearRealmId={draft.year_realm_id} lore={lore} chapters={chapters} editor={editorRef} beforeGenerate={save} dock={docket} zen={zen} director={panels.director} setDirector={(director) => setPanels({ director })}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span role="status" aria-live="polite" className={cn("inline-flex items-center gap-1.5", status === "error" && "text-destructive")}><SIcon className={cn("h-3.5 w-3.5", status === "saving" && "animate-spin")} />{sLabel}{(status === "error" || status === "dirty") && <button type="button" className="underline" onClick={() => void save()}>{status === "error" ? "Retry" : "Save now"}</button>}</span>
        {status !== "saved" && <span className={cn(!locallyProtected && "text-destructive")}>{locallyProtected ? "Recovery copy on this device" : "Local recovery unavailable"}</span>}
        <span>{words.toLocaleString()} words · {readingMinutes(words)} min read</span>
      </div>
      <Input aria-label="Chapter title" value={draft.title} onValueChange={value => update({ title: value })} className="mt-3 h-auto min-h-12 w-full rounded-sm bg-transparent py-2 font-display text-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-3xl md:text-4xl" />
      {!zen && <section>
        <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={status==="saving"} onClick={()=>{void save().then(ok=>{if(ok&&latest.current===lastSaved.current)return navigate({to:"/p/$projectId/lore",params:{projectId},search:{studio:"audio",book:meta.manuscript_id,chapter:meta.id}});});}}>Narrate this chapter</Button>
        <Button variant="ghost" size="sm" className="mt-2 min-h-11" aria-expanded={panels.header} onClick={() => setPanels({ header: !panels.header })}>{panels.header ? <ChevronUp /> : <ChevronDown />}Chapter details</Button>
        {panels.header && <><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <LorePick label="Point of view" value={draft.pov_character_id} options={people} onChange={(v) => update({ pov_character_id: v })} />
          <LorePick label="Setting" value={draft.location_id} options={places} onChange={(v) => update({ location_id: v })} />
          <div className="min-w-0 sm:col-span-2">{chronology.isError?<p className="text-xs text-destructive">Calendar information could not be loaded. Existing dates are preserved.</p>:!chronology.data?<p className="text-xs text-muted-foreground">Loading calendars…</p>:<ChapterDateField key={meta.id+":"+String(draft.year)+":"+String(draft.year_realm_id)} year={draft.year} realmId={draft.year_realm_id??null} locationRealm={lore.find(e=>e.id===draft.location_id)?.realm_id} chronology={chronology.data} onChange={(year,year_realm_id)=>update({year,year_realm_id})}/>}</div>
          <label className="text-xs text-muted-foreground">Status
            <Select value={draft.status} onValueChange={(v) => update({ status: v })}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>{WRITING_STATUSES.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}</SelectContent></Select></label>
        </div>
        <ChapterCast projectId={projectId} chapterId={meta.id} povId={draft.pov_character_id} lore={lore} /></>}
        <Button variant="ghost" size="sm" className="mt-2 min-h-11" aria-expanded={panels.beats} onClick={() => setPanels({ beats: !panels.beats })}>{panels.beats ? <ChevronUp /> : <ChevronDown />}Outline & beats</Button>
        {panels.beats && <div className="space-y-3"><Textarea aria-label="Chapter premise" placeholder="Chapter premise or existing outline…" rows={2} value={draft.summary ?? ""} onValueChange={value => update({ summary: value || null })} className="mt-3 text-sm" /><ChapterBeats projectId={projectId} chapterId={meta.id} /></div>}
      </section>}
      <div className="manuscript mt-4 min-w-0 break-words font-serif text-base leading-relaxed sm:text-lg">
        <LoreEditor onIllustrate={()=>{const p=selectedPassage(editorRef.current); if(p)setPassage(p);}} projectId={projectId} onEditorReady={(editor) => { editorRef.current = editor; }} content={draft.content} onChange={(content) => update({ content })} entries={lore} placeholder="Begin the chapter… type @ to bring in a character or place"
          onOpenMention={(id) => navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: id } })} />
      </div>
      {!zen && <AlertDialog>
        <AlertDialogTrigger asChild><Button variant="ghost" size="sm" className="mt-10 text-destructive"><Trash2 />Delete chapter</Button></AlertDialogTrigger>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete “{readableWriting(draft.title)}”?</AlertDialogTitle><AlertDialogDescription>This chapter's text is removed. This can't be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={remove}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>}
    </StoryWorkbench>
  );
}

function LorePick({ label, value, options, onChange }: { label: string; value: string | null; options: { id: string; name: string }[]; onChange: (v: string | null) => void }) {
  return (
    <label className="text-xs text-muted-foreground">{label}
      <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
        <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value={NONE}>None</SelectItem>{options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  );
}
