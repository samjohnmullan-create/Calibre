import { ReviewQueueProvider, ReviewQueueBar } from "@/components/ek/ReviewQueue";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { projectQuery, projectsQuery } from "@/lib/ek/api";
import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Home, Map, ScrollText, Dna, Clock, Network, PenLine, Clapperboard, Search, Settings, MoreHorizontal, ChevronsUpDown, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useProject, useProjects } from "@/lib/ek/api";
import { SearchPalette } from "@/components/ek/SearchPalette";
import { FeedbackDialog } from "@/components/ek/FeedbackDialog";
import { SparkModeSwitch } from "@/components/ek/SparkModeSwitch";
import { MessageSquareHeart } from "lucide-react";
import { Brand } from "@/components/ek/Brand";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePrefs } from "@/lib/ek/prefs";
import { ThemePickerButton } from "@/components/ek/ThemePicker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CoinBadge } from "@/components/ek/CoinBadge";
import { FounderAccountBadge } from "@/components/ek/Founding50";
import { requireBeta } from "@/lib/ek/beta";
import { FieldGuideButton, FieldGuideProvider } from "@/components/ek/FieldGuide";

export const Route = createFileRoute("/_authenticated/p/$projectId")({
  beforeLoad: requireBeta,
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(projectQuery(params.projectId)); void context.queryClient.prefetchQuery(projectsQuery()); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false }, component: ProjectShell });

const NAV = [
  { to: "/p/$projectId", label: "Home", icon: Home, exact: true },
  { to: "/p/$projectId/atlas", label: "Atlas", icon: Map, feature: "atlas" as const },
  { to: "/p/$projectId/lore", label: "Lore", icon: ScrollText },
  { to: "/p/$projectId/species", label: "Species", icon: Dna },
  { feature: "timeline" as const, to: "/p/$projectId/timeline", label: "Timeline", icon: Clock },
  { feature: "relationships" as const, to: "/p/$projectId/relationships", label: "Relationships", icon: Network },
  { feature: "write" as const, to: "/p/$projectId/write", label: "Write", icon: PenLine },
] as const;

function ProjectShell() {
  const { projectId } = Route.useParams();
  const { data: project } = useProject(projectId);
  const { data: projects } = useProjects();
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isAtlasMap = /\/atlas\/(?!import)[^/]+$/.test(loc.pathname);
  const sceneActive=loc.pathname.replace(/\/$/,"")===`/p/${projectId}/lore`&&new URLSearchParams(loc.searchStr).get("studio")==="scenes";
  const active = (to: string, exact?: boolean) => {
    if(to==="/p/$projectId/lore"&&sceneActive)return false;
    const path = to.replace("$projectId", projectId);
    return exact ? loc.pathname === path || loc.pathname === path + "/" : loc.pathname.startsWith(path);
  };
  async function signOut() {
    await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); navigate({ to: "/auth", replace: true });
  }
  const { data: prefs } = usePrefs();
  const on = (n: (typeof NAV)[number]) => !("feature" in n) || prefs?.features[n.feature] !== false;
  const nav = NAV.filter(on);
  const mobileTabs = nav.filter((n) => n.to !== "/p/$projectId/species");
  const w = mobileTabs.find((n) => n.to.endsWith("/write"));
  const tabs: (typeof NAV)[number][] = w ? [...mobileTabs.filter((n) => n !== w).slice(0, 3), w] : mobileTabs.slice(0, 4);
  const more = nav.filter((n) => !tabs.includes(n));

  return (
    <ReviewQueueProvider><FieldGuideProvider projectId={projectId}>
    <div className="material-workspace flex h-[100dvh] bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-sidebar/30 backdrop-blur-[4px] backdrop-saturate-150 md:flex">
        <div className="px-6 pt-6"><Link to="/projects"><Brand /></Link></div>
        <DropdownMenu>
          <DropdownMenuTrigger className="mx-4 mt-6 flex items-center justify-between rounded-md border bg-background px-3 py-3 text-left text-sm hover:bg-sidebar-accent">
            <span className="truncate font-medium">{project?.name ?? "…"}</span><ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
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
        <nav className="mt-6 flex-1 space-y-1 px-4" aria-label="Project navigation">
          {nav.map((n, i) => (
            <div key={n.to}>
              {i > 0 && nav[i - 1].to === "/p/$projectId" && <p className="eyebrow mb-2 mt-6 px-3">Worldbuilding</p>}
              {n.to.endsWith("/write") && <p className="eyebrow mb-2 mt-6 px-3">Storytelling</p>}
              <Link to={n.to} params={{ projectId }} aria-current={active(n.to, "exact" in n) ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm transition", active(n.to, "exact" in n) ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60")}>
                <n.icon className="h-4 w-4" />{n.label}
              </Link>
            </div>
          ))}
          <Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"scenes"}} aria-current={sceneActive?"page":undefined} className={cn("flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm transition",sceneActive?"bg-sidebar-accent font-semibold text-sidebar-accent-foreground":"text-sidebar-foreground hover:bg-sidebar-accent/60")}><Clapperboard className="h-4 w-4"/>Scene Studio</Link>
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
          <header className="flex items-center justify-between border-b px-4 py-2.5 md:hidden">
            <Link to="/projects" className="flex min-w-0 items-center gap-2"><Brand small /><span className="truncate font-display text-base">{project?.name}</span></Link>
            <div className="flex shrink-0 items-center"><FieldGuideButton variant="icon" /><Button variant="ghost" size="icon" aria-label="Search" onClick={() => setSearchOpen(true)}><Search className="h-5 w-5" /></Button></div>
          </header>
        )}
        <ReviewQueueBar projectId={projectId}/>
        <main className={cn("min-h-0 flex-1", isAtlasMap ? "overflow-hidden" : "overflow-y-auto pb-20 md:pb-0")}>
          <Outlet />
        </main>
        {/* Mobile tab bar */}
        <nav className={cn("fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/60 pb-[env(safe-area-inset-bottom)] backdrop-blur-[4px] backdrop-saturate-150 md:hidden", isAtlasMap && "hidden")}>
          {tabs.map((n) => (
            <Link key={n.to} to={n.to} params={{ projectId }} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px]", active(n.to, "exact" in n) ? "text-primary" : "text-muted-foreground")}>
              <n.icon className="h-5 w-5" />{n.label}
            </Link>
          ))}
          <Button variant="ghost" onClick={() => setMoreOpen(true)} aria-label="More pages" className={cn("h-auto flex-col gap-0.5 rounded-none py-2 text-[11px]", (sceneActive||more.some((n) => active(n.to))) ? "text-primary bg-accent" : "text-muted-foreground")}><MoreHorizontal className="h-5 w-5" />More</Button>
        </nav>
      </div>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader><SheetTitle>More</SheetTitle></SheetHeader>
          <div className="grid gap-1 p-2 pb-6">
            <FounderAccountBadge />
            <Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"scenes"}} onClick={()=>setMoreOpen(false)} className={cn("flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent",sceneActive&&"bg-accent")}><Clapperboard className="h-5 w-5 text-primary"/>Scene Studio</Link>
            {more.map((n) => (
              <Link key={n.to} to={n.to} params={{ projectId }} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent"><n.icon className="h-5 w-5 text-primary" />{n.label}</Link>
            ))}
            <Link to="/p/$projectId/settings" params={{ projectId }} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent"><Settings className="h-5 w-5" />Settings & export</Link>
            <FieldGuideButton variant="sheet" onOpened={() => setMoreOpen(false)} />
            <button type="button" onClick={() => { setMoreOpen(false); setFeedbackOpen(true); }} className="flex items-center gap-3 rounded-md px-3 py-3 text-left hover:bg-accent"><MessageSquareHeart className="h-5 w-5" />Send feedback</button>
            <ThemePickerButton className="h-12 justify-start" />
            <Link to="/projects" className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent"><ChevronsUpDown className="h-5 w-5" />Switch project</Link>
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
