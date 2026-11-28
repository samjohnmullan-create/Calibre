import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, Clock3, Lightbulb, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { usePrefs, useSavePrefs } from "@/lib/ek/prefs";
import { useMyRole } from "@/lib/ek/api";
import { chapterForPath, checklistStateOf, isGuideShortcut, withChecklistState, type GuideChapterId } from "@/lib/ek/guide";
import { SHORTCUTS, chapterById, searchGuide, visibleChapters, type GuideChapter, type GuideLink } from "@/lib/ek/field-guide";
import { useWebMCP } from "use-webmcp-tool";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";

type GuideApi = { open: (chapter?: GuideChapterId) => void };
const GuideContext = createContext<GuideApi | null>(null);

/** Open the Field Guide from anywhere inside a world. */
export function useFieldGuide(): GuideApi {
  return useContext(GuideContext) ?? { open: () => undefined };
}

export function FieldGuideProvider({ projectId, children }: { projectId: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [chapter, setChapter] = useState<GuideChapterId | null>(null);
  const show = useCallback((c?: GuideChapterId) => { setChapter(c ?? null); setOpen(true); }, []);
  const { data: prefs } = usePrefs();
  const available = visibleChapters(prefs?.features ?? {});
  useWebMCP({
    name: "open_field_guide",
    description: "Open the Field Guide for an available topic in the current world.",
    enabled: !!prefs,
    inputSchema: { type: "object", properties: { chapter: { type: "string", enum: available.map(c => c.id), description: "Guide topic to open." } }, required: ["chapter"], additionalProperties: false },
    execute: ({ chapter: requested }: { chapter: string }) => runWebMCPTool("open_field_guide", () => {
      const selected = available.find(c => c.id === requested);
      if (!selected) throw new Error("That guide topic is unavailable in this world.");
      show(selected.id);
      return "Field Guide opened.";
    }),
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isGuideShortcut(e, e.target as HTMLElement | null)) return;
      e.preventDefault(); show();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show]);
  const api = useMemo(() => ({ open: show }), [show]);
  return (
    <GuideContext.Provider value={api}>
      {children}
      <FieldGuideSheet projectId={projectId} open={open} onOpenChange={setOpen} chapter={chapter} setChapter={setChapter} />
    </GuideContext.Provider>
  );
}

/** Field Guide trigger. "sidebar" matches the sidebar links, "icon" suits headers and map toolbars. */
export function FieldGuideButton({ variant = "sidebar", chapter, className, onOpened, tone = "ghost" }: { variant?: "sidebar" | "icon" | "sheet"; chapter?: GuideChapterId; className?: string; onOpened?: () => void; tone?: "ghost" | "secondary" }) {
  const guide = useFieldGuide();
  const click = () => { onOpened?.(); guide.open(chapter); };
  if (variant === "icon") return <Button variant={tone} size="icon" aria-label="Open the Field Guide" title="Field Guide (?)" onClick={click} className={className}><BookOpen className={tone === "secondary" ? "h-4 w-4" : "h-5 w-5"} /></Button>;
  if (variant === "sheet") return <Button variant="ghost" onClick={click} className={cn("h-12 justify-start gap-3 px-3", className)}><BookOpen className="h-5 w-5 text-primary" />Field Guide</Button>;
  return (
    <button type="button" onClick={click} className={cn("flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-sidebar-foreground hover:bg-sidebar-accent", className)}>
      <BookOpen className="h-4 w-4" /><span className="flex-1">Field Guide</span>
      <kbd className="rounded border bg-background/60 px-1.5 font-mono text-[10px] text-muted-foreground">?</kbd>
    </button>
  );
}

function FieldGuideSheet({ projectId, open, onOpenChange, chapter, setChapter }: {
  projectId: string; open: boolean; onOpenChange: (o: boolean) => void; chapter: GuideChapterId | null; setChapter: (c: GuideChapterId | null) => void;
}) {
  const loc = useLocation();
  const { data: prefs } = usePrefs();
  const chapters = useMemo(() => visibleChapters(prefs?.features ?? {}), [prefs?.features]);
  const here = chapterForPath(loc.pathname);
  const [q, setQ] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [chapter]);
  useEffect(() => { if (!open) setQ(""); }, [open]);
  const current = chapter && chapters.some((c) => c.id === chapter) ? chapterById(chapter) : null;
  const hits = useMemo(() => searchGuide(chapters, q), [chapters, q]);
  const nextOf = (c: GuideChapter) => { const i = chapters.findIndex((x) => x.id === c.id); return chapters[i + 1] ?? null; };
  useWebMCP({
    name: "read_field_guide",
    description: "Read the guide content currently shown in the open Field Guide.",
    enabled: open,
    annotations: { readOnlyHint: true },
    execute: () => runWebMCPTool("read_field_guide", () => current
      ? [current.title, current.summary, ...current.sections.map(s => `${s.title}: ${s.body}`)].join("\n").slice(0, 6000)
      : (q.trim() ? hits.map(h => h.chapter) : chapters).map(c => `${c.id}: ${c.title} — ${c.summary}`).join("\n")),
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b px-5 pb-4 pt-5 text-left">
          <p className="eyebrow">Field Guide</p>
          <SheetTitle className="pr-8 font-display text-2xl font-normal">{current ? current.title : "How Forge & Ink works"}</SheetTitle>
          <SheetDescription>{current ? current.summary : "Short guides to every part of your world. Read one, then try it — this guide stays a tap away."}</SheetDescription>
          {!current && <div className="relative pt-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 mt-0.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the Field Guide" placeholder="Search guides, e.g. calibrate, secrets, coins" className="h-11 pl-9" />
          </div>}
        </SheetHeader>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {current ? <ChapterView chapter={current} projectId={projectId} next={nextOf(current)} onBack={() => setChapter(null)} onNext={(c) => setChapter(c)} onNavigate={() => onOpenChange(false)} />
            : q.trim() ? <SearchResults hits={hits} q={q} onPick={(c) => { setChapter(c); setQ(""); }} />
            : <ChapterIndex chapters={chapters} here={here} onPick={setChapter} />}
        </div>
        <ChecklistRestore projectId={projectId} />
      </SheetContent>
    </Sheet>
  );
}

function ChapterIndex({ chapters, here, onPick }: { chapters: GuideChapter[]; here: GuideChapterId; onPick: (c: GuideChapterId) => void }) {
  const local = chapters.find((c) => c.id === here);
  return (
    <div className="space-y-6">
      {local && <section aria-label="For this page">
        <p className="eyebrow mb-2">For this page</p>
        <button type="button" onClick={() => onPick(local.id)} className="group flex w-full items-start gap-3 rounded-lg border border-primary/50 bg-accent/40 p-4 text-left transition hover:border-primary">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary/15 text-primary"><local.icon className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-display text-lg leading-tight group-hover:text-primary">{local.title}</span><span className="mt-1 block text-sm text-muted-foreground">{local.summary}</span></span>
          <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
        </button>
      </section>}
      <section aria-label="All guides">
        <p className="eyebrow mb-2">All guides</p>
        <ul className="divide-y rounded-lg border bg-card/60">
          {chapters.map((c) => (
            <li key={c.id}><button type="button" onClick={() => onPick(c.id)} className="group flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/40">
              <c.icon className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium group-hover:text-primary">{c.title}</span><span className="block truncate text-xs text-muted-foreground">{c.summary}</span></span>
              <span className="shrink-0 text-xs text-muted-foreground">{c.minutes} min</span>
            </button></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function SearchResults({ hits, q, onPick }: { hits: ReturnType<typeof searchGuide>; q: string; onPick: (c: GuideChapterId) => void }) {
  if (!hits.length) return <p className="text-sm text-muted-foreground">Nothing in the guide matches “{q.trim()}”. Try a shorter word, such as map, link or coins.</p>;
  return (
    <ul className="space-y-2" aria-label="Search results">
      {hits.map((h, i) => (
        <li key={`${h.chapter.id}-${i}`}><button type="button" onClick={() => onPick(h.chapter.id)} className="group w-full rounded-lg border bg-card/60 p-3 text-left hover:border-primary/60">
          <span className="flex items-center gap-2 text-xs text-muted-foreground"><h.chapter.icon className="h-3.5 w-3.5 text-primary" />{h.chapter.title}</span>
          <span className="mt-1 block text-sm font-medium group-hover:text-primary">{h.section?.title ?? h.chapter.summary}</span>
          {h.section && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{h.section.body}</span>}
        </button></li>
      ))}
    </ul>
  );
}

function ChapterView({ chapter, projectId, next, onBack, onNext, onNavigate }: {
  chapter: GuideChapter; projectId: string; next: GuideChapter | null; onBack: () => void; onNext: (c: GuideChapterId) => void; onNavigate: () => void;
}) {
  return (
    <article className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2"><ArrowLeft />All guides</Button>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />{chapter.minutes} min read</span>
      </div>
      {chapter.flow.length > 0 && <FlowDiagram icon={chapter.icon} steps={chapter.flow} />}
      {chapter.id === "shortcuts" ? <ShortcutTable /> : chapter.sections.map((s, i) => (
        <section key={s.title} className="flex gap-3">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-primary/50 font-display text-sm text-primary">{i + 1}</span>
          <div className="min-w-0">
            <h3 className="font-display text-lg leading-tight">{s.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
            {s.steps && <ul className="mt-2 space-y-1.5 text-sm">{s.steps.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{t}</li>)}</ul>}
          </div>
        </section>
      ))}
      {chapter.tips?.map((t) => (
        <p key={t} className="flex gap-2 rounded-lg border bg-accent/30 p-3 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{t}</p>
      ))}
      {chapter.links.length > 0 && <div className="flex flex-wrap gap-2 border-t pt-5">
        {chapter.links.map((l, i) => <GuideLinkButton key={l.to + l.label} link={l} projectId={projectId} primary={i === 0} onClick={onNavigate} />)}
      </div>}
      {next && <button type="button" onClick={() => onNext(next.id)} className="group flex w-full items-center justify-between rounded-lg border p-3 text-left hover:border-primary/60">
        <span><span className="block text-xs text-muted-foreground">Next guide</span><span className="block font-medium group-hover:text-primary">{next.title}</span></span><ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
      </button>}
    </article>
  );
}

function GuideLinkButton({ link, projectId, primary, onClick }: { link: GuideLink; projectId: string; primary: boolean; onClick: () => void }) {
  const variant = primary ? "default" : "outline";
  if (link.to === "/coins") return <Button variant={variant} asChild><Link to="/coins" onClick={onClick}>{link.label}</Link></Button>;
  return <Button variant={variant} asChild><Link to={link.to} params={{ projectId }} onClick={onClick}>{link.label}</Link></Button>;
}

/** A small left-to-right picture of the chapter's workflow. */
function FlowDiagram({ icon: Icon, steps }: { icon: GuideChapter["icon"]; steps: string[] }) {
  return (
    <div className="rounded-lg border bg-card/60 p-3" aria-label={`Workflow: ${steps.join(", then ")}`} role="img">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="grid h-8 w-8 place-items-center rounded-md bg-primary/15 text-primary"><Icon className="h-4 w-4" /></span>
        {steps.map((s, i) => (
          <span key={s} className="flex items-center gap-1.5">
            {i > 0 && <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />}
            <span className="rounded-full border bg-background/60 px-2.5 py-1 text-xs font-medium">{s}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function ShortcutTable() {
  return (
    <ul className="divide-y rounded-lg border bg-card/60">
      {SHORTCUTS.map((s) => (
        <li key={s.action} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
          <span>{s.action}</span>
          <span className="flex shrink-0 gap-1">{s.keys.map((k) => <kbd key={k} className="rounded border bg-background px-1.5 py-0.5 font-mono text-[11px]">{k}</kbd>)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Lets editors bring back the getting-started checklist after hiding it. */
function ChecklistRestore({ projectId }: { projectId: string }) {
  const { data: prefs } = usePrefs();
  const { data: role } = useMyRole(projectId);
  const save = useSavePrefs();
  if (!prefs || (role !== "owner" && role !== "editor") || checklistStateOf(prefs.checklist, projectId) !== "hidden") return null;
  const restore = () => save.mutate({ ...prefs, checklist: withChecklistState(prefs.checklist, projectId, "open") }, {
    onSuccess: () => toast.success("Getting started is back on this world's Home"),
    onError: () => toast.error("Couldn't bring back the checklist"),
  });
  return (
    <div className="border-t px-5 py-3">
      <Button variant="ghost" size="sm" disabled={save.isPending} onClick={restore} className="w-full justify-start text-muted-foreground"><RotateCcw />Show the getting-started checklist on Home</Button>
    </div>
  );
}
