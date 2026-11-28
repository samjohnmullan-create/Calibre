import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Globe, BookOpen, Dices, Orbit, LogOut, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { projectsQuery, qk } from "@/lib/ek/api";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Brand } from "@/components/ek/Brand";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { usePrefs, useSavePrefs } from "@/lib/ek/prefs";
import { PROJECT_STARTS, prefsForIntent, DEFAULT_PREFS, type Prefs } from "@/lib/ek/theme";
import { Onboarding } from "@/components/ek/Onboarding";
import { ThemePickerButton, FeatureToggles } from "@/components/ek/ThemePicker";
import { CoinBadge } from "@/components/ek/CoinBadge";
import { FounderAccountBadge, FounderDashboardCard } from "@/components/ek/Founding50";
import { FeedbackDialog } from "@/components/ek/FeedbackDialog";
import { WorldCards, WorldsHero } from "@/components/ek/WorldsHome";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CircleUser, Coins, ShieldCheck, MessageSquareHeart, Map as MapIcon } from "lucide-react";
import { requireBeta, useIsAdmin } from "@/lib/ek/beta";
import { documentNotes, isBackup, type Backup, type ParsedNote } from "@/lib/ek/transfer";
import { insertNotes, restoreBackup } from "@/lib/ek/transfer-client";
import { DOC_ACCEPT, fileTitle, readDocuments } from "@/lib/ek/doc-import";
import { BUILTIN_TYPES } from "@/lib/ek/lore-types";
import { Upload } from "lucide-react";

export const Route = createFileRoute("/_authenticated/projects")({
  staticData: { sitemap: false },
  beforeLoad: requireBeta,
  loader: async ({ context }) => { await context.queryClient.ensureQueryData(projectsQuery()); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  head: () => ({ meta: [{"title": "Your worlds — Forge & Ink"}, {"name": "description", "content": "Create and manage your Forge & Ink worldbuilding projects."}, {"property": "og:title", "content": "Your worlds — Forge & Ink"}, {"property": "og:description", "content": "Create and manage your Forge & Ink worldbuilding projects."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: ProjectsPage,
});

const START_ICONS = { world: Globe, novel: BookOpen, rpg: Dices, universe: Orbit, custom: Sparkles };
const TEMPLATES = PROJECT_STARTS.map((t) => ({ ...t, icon: START_ICONS[t.key] }));

function ProjectsPage() {
  const { data: projects } = useSuspenseQuery(projectsQuery());
  const [creating, setCreating] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: prefs } = usePrefs();
  const { data: isAdmin } = useIsAdmin();
  const empty = projects.length === 0;

  async function signOut() {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  if (prefs?.stored && !prefs.intent) return <Onboarding />;
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-5 sm:py-5">
        <Link to="/projects" aria-label="Forge & Ink home" className="shrink-0 [&_img]:h-14 sm:[&_img]:h-16"><Brand /></Link>
        <div className="ml-auto flex items-center gap-1"><CoinBadge /><ThemePickerButton label="Theme" className="px-2.5 sm:px-4" />
          <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Account menu"><CircleUser className="h-5 w-5" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <FounderAccountBadge />
              <DropdownMenuItem asChild><Link to="/">Forge & Ink home</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/coins"><Coins className="mr-2 h-4 w-4" />Coins</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/updates"><Sparkles className="mr-2 h-4 w-4" />What's new</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/roadmap"><MapIcon className="mr-2 h-4 w-4" />Roadmap</Link></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setFeedbackOpen(true)}><MessageSquareHeart className="mr-2 h-4 w-4" />Send feedback</DropdownMenuItem>
              {isAdmin && <DropdownMenuItem asChild><Link to="/admin"><ShieldCheck className="mr-2 h-4 w-4" />Beta admin</Link></DropdownMenuItem>}
              <DropdownMenuSeparator /><DropdownMenuItem onSelect={signOut}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu></div>
      </header>
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      <main className="mx-auto max-w-5xl px-5 pb-20">
        {empty || creating ? (
          <NewProject onCancel={projects?.length ? () => setCreating(false) : undefined} />
        ) : (
          <>
            {projects && (
              <>
                <FounderDashboardCard />
                <WorldsHero projects={projects} onNewProject={() => setCreating(true)} />
                <div className="mt-10 flex items-end justify-between gap-4">
                  <div><p className="eyebrow">Your projects</p><h2 className="mt-1 text-2xl font-semibold">Where to today?</h2></div>
                  <ImportWorld />
                </div>
                <WorldCards projects={projects} templateLabel={(k) => TEMPLATES.find((t) => t.key === k)?.label} />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function NewProject({ onCancel }: { onCancel?: () => void }) {
    const qc = useQueryClient();
    const navigate = useNavigate();
    const [template, setTemplate] = useState("world");
    const [name, setName] = useState("");
    const [world, setWorld] = useState("");
    const [busy, setBusy] = useState(false);
    const { data: prefs } = usePrefs();
    const savePrefs = useSavePrefs();
    const [features, setFeatures] = useState<Prefs["features"]>(() => ({ ...prefsForIntent("world").features }));
    async function create(e: React.FormEvent) {
      e.preventDefault(); if (!name.trim()) return; setBusy(true);
      try {
        const { data: u } = await supabase.auth.getUser();
        if (!u.user) throw new Error("Please sign in before creating a project.");
        const { data: p, error } = await supabase.from("projects").insert({ name: name.trim(), template, owner_id: u.user.id }).select("*").single();
        if (error) throw error;
        if (world.trim()) {
          const { error: e2 } = await supabase.from("realms").insert({ project_id: p.id, name: world.trim(), kind: "world" });
          if (e2) throw e2;
        }
        await savePrefs.mutateAsync({ ...(prefs ?? DEFAULT_PREFS), intent: prefs?.intent ?? "world", features });
        qc.invalidateQueries({ queryKey: qk.projects });
        navigate({ to: "/p/$projectId", params: { projectId: p.id } });
      } catch (err) { toast.error((err as Error).message); setBusy(false); }
    }
    return (
      <form onSubmit={create} className="mx-auto max-w-2xl pt-8">
        <p className="eyebrow">New project</p>
        <h1 className="mt-1 text-3xl font-semibold md:text-4xl">What would you like to create?</h1>
        <p className="mt-2 text-sm text-muted-foreground">Just a starting point — you can grow it into anything later.</p>
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TEMPLATES.map((t) => (
            <Button variant="outline" type="button" key={t.key} aria-pressed={template === t.key} onClick={() => { setTemplate(t.key); setFeatures(prefsForIntent(t.intent).features); }}
              className={cn("flex h-auto min-h-20 flex-col items-start justify-start gap-2 whitespace-normal rounded-lg bg-card p-3 text-left text-sm transition", template === t.key ? "border-primary ring-1 ring-primary" : "hover:border-primary/50")}>
              <t.icon className={cn("h-5 w-5", template === t.key ? "text-primary" : "text-muted-foreground")} /><span className="font-medium">{t.label}</span>
              <span className="text-xs font-normal leading-relaxed text-muted-foreground">{t.outline}</span>
            </Button>
          ))}
        </div>
        <section className="mt-6 space-y-3" aria-label="Workspace sections">
          <h2 className="text-xl font-semibold">Choose your sections</h2>
          <p className="text-sm text-muted-foreground">Lore is always included. These workspace choices apply across your projects; change them later in Settings & export. Switching a section off never deletes your work.</p>
          <FeatureToggles value={features} onChange={setFeatures} disabled={busy} />
        </section>
        <div className="mt-6 space-y-4">
          <div className="space-y-1.5"><Label htmlFor="pn">Project name</Label><Input id="pn" autoFocus placeholder="The Shattered Realms" value={name} onChange={(e) => setName(e.target.value)} className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="wn">First world <span className="text-muted-foreground">(optional)</span></Label><Input id="wn" placeholder="Asterra" value={world} onChange={(e) => setWorld(e.target.value)} className="h-11" /></div>
        </div>
        <div className="mt-6 flex gap-2">
          <Button type="submit" disabled={busy || !name.trim()} className="h-11">{busy ? "Creating…" : "Create project"}</Button>
          {onCancel && <Button type="button" variant="ghost" className="h-11" onClick={onCancel}>Cancel</Button>}
        </div>
      </form>
    );
}

function ImportWorld() {
  const qc = useQueryClient(); const navigate = useNavigate(); const [busy, setBusy] = useState(false);
  async function load(files: File[]) {
    if (!files.length) return; setBusy(true);
    let created: string | undefined;
    try {
      const { data: u } = await supabase.auth.getUser(); if (!u.user) throw new Error("Please sign in first.");
      const json = files.length === 1 && /\.json$/i.test(files[0].name);
      let backup: Backup | undefined;
      let notes: ParsedNote[] = [];
      if (json) {
        const data: unknown = JSON.parse(await files[0].text());
        if (!isBackup(data)) throw new Error("That isn't a Forge & Ink backup file.");
        backup = data;
      } else {
        if (files.some((f) => /\.json$/i.test(f.name))) throw new Error("Import a backup (.json) on its own, or choose only documents.");
        if (files.some((f) => /\.doc$/i.test(f.name))) throw new Error("Older .doc files can't be read — open it in Word and save as .docx first.");
        const texts = await readDocuments(files);
        notes = texts.flatMap((t, i) => documentNotes(t, fileTitle(files[i].name))).map((n) => ({ ...n, type: BUILTIN_TYPES.some((t) => t.key === n.type) ? n.type : "concept" }));
        if (!notes.length) throw new Error("No text found in those files.");
      }
      const name = backup ? (backup.project?.name ?? "Imported world") + "" : fileTitle(files[0].name);
      const { data: p, error } = await supabase.from("projects").insert({ name, template: backup?.project?.template ?? "world", description: backup?.project?.description ?? null, owner_id: u.user.id }).select("id").single();
      if (error) throw error;
      created = p.id;
      if (backup) { await restoreBackup(p.id, backup); toast.success("World imported"); }
      else { const made = await insertNotes(p.id, notes); toast.success(`Created ${made.length} lore ${made.length === 1 ? "entry" : "entries"}`, { description: "Want Spark to sort them into characters, places and links? Use Settings & export → Smart Import." }); }
      qc.invalidateQueries({ queryKey: qk.projects });
      navigate(backup ? { to: "/p/$projectId", params: { projectId: p.id } } : { to: "/p/$projectId/lore", params: { projectId: p.id } });
    } catch (e) {
      // Never leave an empty half-imported world behind.
      if (created) { await supabase.from("projects").delete().eq("id", created); qc.invalidateQueries({ queryKey: qk.projects }); }
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }
  return <Button variant="secondary" asChild disabled={busy}><label className="cursor-pointer" title="A Forge & Ink backup (.json), or Word, Markdown or text documents"><Upload className="mr-1.5 h-4 w-4" />{busy ? "Importing…" : "Import world"}<input type="file" hidden multiple aria-label="Import world from a backup or documents" accept={`.json,application/json,${DOC_ACCEPT},.doc`} onChange={(e) => { load([...(e.target.files ?? [])]); e.target.value = ""; }} /></label></Button>;
}
