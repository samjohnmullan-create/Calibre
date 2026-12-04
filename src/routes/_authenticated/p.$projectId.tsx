import { ReviewQueueProvider } from "@/components/ek/ReviewQueue";
import { SparkActivityCentre } from "@/components/ek/SparkActivityCentre";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { projectQuery, projectsQuery } from "@/lib/ek/api";
import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AudioLines, Globe2, Orbit, Home, Map, ScrollText, Dna, Clock, Network, PenLine, Clapperboard, Search, Settings, MoreHorizontal, ChevronsUpDown, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMyRole, useProject, useProjects } from "@/lib/ek/api";
import { SearchPalette } from "@/components/ek/SearchPalette";
import { FeedbackDialog } from "@/components/ek/FeedbackDialog";
import { SparkModeSwitch } from "@/components/ek/SparkModeSwitch";
import { MessageSquareHeart } from "lucide-react";
import { Brand } from "@/components/ek/Brand";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { usePrefs } from "@/lib/ek/prefs";
import { ThemePickerButton } from "@/components/ek/ThemePicker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CoinBadge } from "@/components/ek/CoinBadge";
import { FounderAccountBadge } from "@/components/ek/Founding50";
import { requireBeta } from "@/lib/ek/beta";
import { FieldGuideButton, FieldGuideProvider } from "@/components/ek/FieldGuide";
import { activeWorkspace, workspaceNavigation, WORKSPACE_GROUPS, type WorkspaceItem } from "@/lib/ek/workspace-navigation";

export const Route = createFileRoute("/_authenticated/p/$projectId")({
  beforeLoad: requireBeta,
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(projectQuery(params.projectId)); void context.queryClient.prefetchQuery(projectsQuery()); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false }, component: ProjectShell });

const ICONS = { universe:Orbit, explore:Globe2, home: Home, atlas: Map, lore: ScrollText, species: Dna, timeline: Clock, relationships: Network, write: PenLine, scenes: Clapperboard, audio: AudioLines } as const;

function WorkspaceLink({ item, projectId, selected, mobile = false, onClick }: { item: WorkspaceItem; projectId: string; selected: boolean; mobile?: boolean; onClick?: () => void }) {
  const Icon = ICONS[item.id];
  const className = cn(mobile
    ? "flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
    : "flex min-h-11 min-w-0 items-center gap-3 rounded-md px-3 py-2 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring",
    selected ? (mobile ? "bg-accent text-primary font-semibold" : "bg-sidebar-accent font-semibold text-sidebar-accent-foreground")
      : (mobile ? "text-muted-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60"));
  const children = <><Icon aria-hidden className={cn("shrink-0", mobile ? "h-5 w-5" : "h-4 w-4")} /><span className="truncate">{item.label}</span></>;
  const common = { params: { projectId }, onClick, className, "aria-current": selected ? "page" as const : undefined };
  if (item.id === "audio") return <Link {...common} to="/p/$projectId/lore" search={{ studio: "audio" }}>{children}</Link>;
  if (item.id === "scenes") return <Link {...common} to="/p/$projectId/lore" search={{ studio: "scenes" }}>{children}</Link>;
  if (item.id === "lore") return <Link {...common} to="/p/$projectId/lore" search={{}}>{children}</Link>;
  return <Link {...common} to={item.to}>{children}</Link>;
}

function ProjectShell() {
  const { projectId } = Route.useParams();
  const { data: project } = useProject(projectId);
  const { data: role } = useMyRole(projectId);
  const { data: projects } = useProjects();
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isAtlasMap = /\/atlas\/(?!import)[^/]+$/.test(loc.pathname);
  const selected = activeWorkspace(projectId, loc.pathname, loc.searchStr);
  async function signOut() {
    await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); navigate({ to: "/auth", replace: true });
  }
  const { data: prefs } = usePrefs();
  const { visible: nav, tabs, more } = workspaceNavigation(prefs?.features);


  return (
    <ReviewQueueProvider projectId={projectId}><FieldGuideProvider projectId={projectId}>
    <div className="material-workspace flex h-[100dvh] bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col overflow-y-auto border-r bg-sidebar/30 backdrop-blur-[4px] backdrop-saturate-150 lg:flex">
        <div className="px-6 pt-6"><Link to="/projects"><Brand /></Link></div>
        <DropdownMenu>
          <DropdownMenuTrigger className="mx-4 mt-6 flex items-center justify-between rounded-md border bg-background px-3 py-3 text-left text-sm hover:bg-sidebar-accent">
            <span className="truncate font-medium">{project?.name ?? "…"}</span><ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            {projects?.map((p) => (
              <DropdownMenuItem key={p.id} onSelect={() => navigate({ to: "/p/$projectId", params: { projectId: p.id } })}>{p.name}</DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate({ to: "/projects" })}>All projects…</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" onClick={() => setSearchOpen(true)} className="mx-4 mt-4 h-11 justify-start gap-2 text-muted-foreground">
          <Search className="h-4 w-4" />Search your world
        </Button>
        <nav className="mt-4 flex-1 space-y-3 px-3 pb-3" aria-label="Project navigation">
          {WORKSPACE_GROUPS.map(group => {
            const items = nav.filter(n => n.group === group);
            return items.length ? <div key={group} className="space-y-0.5">
              {group !== "Overview" && <p className="eyebrow mb-1 px-3 pt-2">{group}</p>}
              {items.map(n => <WorkspaceLink key={n.id} item={n} projectId={projectId} selected={selected === n.id} />)}
            </div> : null;
          })}
        </nav>
        <div className="border-t p-4">
          <FieldGuideButton />
          <Link to="/p/$projectId/settings" params={{ projectId }} className="flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent"><Settings className="h-4 w-4" />Settings & export</Link>
          <button type="button" onClick={() => setFeedbackOpen(true)} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent"><MessageSquareHeart className="h-4 w-4" />Send feedback</button>
          <CoinBadge className="mt-1 w-full px-3" />
          <div className="mt-2 flex items-center justify-between gap-2">
            <ThemePickerButton label="Theme" className="justify-start text-sidebar-foreground" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Account menu"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent><FounderAccountBadge /><div className="px-2 py-1.5"><p className="mb-1 text-xs font-medium text-muted-foreground">Spark mode</p><SparkModeSwitch compact /></div><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => navigate({ to: "/projects" })}>All projects</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate({ to: "/" })}>Forge & Ink home</DropdownMenuItem><DropdownMenuItem onSelect={() => setFeedbackOpen(true)}><MessageSquareHeart className="mr-2 h-4 w-4" />Send feedback</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem onSelect={signOut}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        {!isAtlasMap && (
          <header className="flex shrink-0 items-center justify-between border-b px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] lg:hidden">
            <Link to="/projects" className="flex min-w-0 items-center gap-2"><Brand small /><span className="truncate font-display text-base">{project?.name}</span></Link>
            <div className="flex shrink-0 items-center"><FieldGuideButton variant="icon" /><Button variant="ghost" size="icon" aria-label="Search" onClick={() => setSearchOpen(true)}><Search className="h-5 w-5" /></Button></div>
          </header>
        )}
        {(role === "owner" || role === "editor") && <SparkActivityCentre key={projectId} projectId={projectId} />}
        <main className={cn("min-h-0 min-w-0 flex-1", isAtlasMap ? "overflow-hidden" : "overflow-y-auto")}>
          <Outlet />
        </main>
        {/* Mobile tab bar */}
        <nav aria-label="Mobile project navigation" className={cn("relative z-40 flex shrink-0 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-[4px] lg:hidden", isAtlasMap && "hidden")}>
          {tabs.map(n => <WorkspaceLink key={n.id} item={n} projectId={projectId} selected={selected === n.id} mobile />)}
          <Button variant="ghost" onClick={() => setMoreOpen(true)} aria-label="More workspaces" aria-expanded={moreOpen} className={cn("h-auto min-h-12 min-w-0 flex-1 flex-col gap-0.5 rounded-none px-1 py-2 text-[11px]", (more.some(n => selected === n.id) || loc.pathname === `/p/${projectId}/settings`) ? "text-primary bg-accent" : "text-muted-foreground")}><MoreHorizontal aria-hidden className="h-5 w-5" />More</Button>
        </nav>
      </div>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader><SheetTitle>More</SheetTitle><SheetDescription className="sr-only">Additional worldbuilding workspaces and account settings</SheetDescription></SheetHeader>
          <div className="grid gap-1 p-2 pb-6">
            <FounderAccountBadge />
            {WORKSPACE_GROUPS.map(group => {
              const items = more.filter(n => n.group === group);
              return items.length ? <div key={group} className="space-y-0.5">
                <p className="eyebrow px-3 pt-2">{group}</p>
                {items.map(n => <WorkspaceLink key={n.id} item={n} projectId={projectId} selected={selected === n.id} onClick={() => setMoreOpen(false)} />)}
              </div> : null;
            })}
            <div className="mx-3 my-1 border-t" />
            <p className="eyebrow px-3 pt-2">Preferences</p>
            <Link to="/p/$projectId/settings" params={{ projectId }} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent"><Settings className="h-5 w-5" />Settings & export</Link>
            <FieldGuideButton variant="sheet" onOpened={() => setMoreOpen(false)} />
            <button type="button" onClick={() => { setMoreOpen(false); setFeedbackOpen(true); }} className="flex items-center gap-3 rounded-md px-3 py-3 text-left hover:bg-accent"><MessageSquareHeart className="h-5 w-5" />Send feedback</button>
            <ThemePickerButton className="h-12 justify-start" />
            <div className="px-3 py-2"><p className="mb-1 text-xs font-medium text-muted-foreground">Spark mode</p><SparkModeSwitch compact /></div>
            <Link to="/projects" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent"><ChevronsUpDown className="h-5 w-5" />Switch project</Link>
            <Button variant="ghost" onClick={signOut} className="h-12 justify-start"><LogOut />Sign out</Button>
          </div>
        </SheetContent>
      </Sheet>
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      <SearchPalette projectId={projectId} open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
    </FieldGuideProvider></ReviewQueueProvider>
  );
}
