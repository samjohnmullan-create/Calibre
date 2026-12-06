import {WorldAuditProvider} from "@/components/ek/WorldAuditProvider";
import { ReviewQueueProvider } from "@/components/ek/ReviewQueue";
import { SparkActivityCentre } from "@/components/ek/SparkActivityCentre";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { projectQuery, projectsQuery } from "@/lib/ek/api";
import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect,useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Search, Settings, MoreHorizontal, ChevronsUpDown, LogOut, PanelLeftClose, PanelLeftOpen, LayoutGrid, Plus, ChevronDown, ChevronRight } from "lucide-react";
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
import { activeWorkspace, workspaceNavigation, WORKSPACE_GROUPS, workspaceMatches, WORKSPACE_DESCRIPTIONS, type WorkspaceItem, type WorkspaceGroup, workspaceGroupOpen } from "@/lib/ek/workspace-navigation";

export const Route = createFileRoute("/_authenticated/p/$projectId")({
  beforeLoad: requireBeta,
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(projectQuery(params.projectId)); void context.queryClient.prefetchQuery(projectsQuery()); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false }, component: ProjectShell });

import {WORKSPACE_ICONS as ICONS} from "@/components/ek/WorkspaceIcons";
import {WorkspaceDestination,WorkspaceTile} from "@/components/ek/WorkspaceDestination";
import {NewEntryDialog} from "@/components/ek/NewEntryDialog";
import {Input} from "@/components/ui/input";

function WorkspaceLink({ item, projectId, selected, mobile = false, compact=false, onClick }: { item: WorkspaceItem; projectId: string; selected: boolean; mobile?: boolean; compact?:boolean; onClick?: () => void }) {
  const Icon = ICONS[item.id];
  const className = cn(mobile
    ? "flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
    : "flex min-h-11 min-w-0 items-center gap-3 rounded-md px-3 py-2 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring",
    compact&&"justify-center px-2", selected ? (mobile ? "bg-accent text-primary font-semibold" : "bg-sidebar-accent font-semibold text-sidebar-accent-foreground")
      : (mobile ? "text-muted-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60"));
  const children = <><Icon aria-hidden className={cn("shrink-0", mobile ? "h-5 w-5" : "h-4 w-4")} /><span className={compact?"sr-only":"truncate"}>{item.label}</span></>;
  return <WorkspaceDestination item={item} projectId={projectId} onClick={onClick} className={className} selected={selected}>{children}</WorkspaceDestination>;
}

function ProjectShell() {
  const { projectId } = Route.useParams();
  const { data: project } = useProject(projectId);
  const { data: role } = useMyRole(projectId);
  const { data: projects } = useProjects();
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [collapsedGroups,setCollapsedGroups]=useState<WorkspaceGroup[]>([]);
  const [compact,setCompact]=useState(false),[launcherQuery,setLauncherQuery]=useState(""),[newOpen,setNewOpen]=useState(false);
  useEffect(()=>{try{setCompact(localStorage.getItem("calibre:compact-navigation")==="1");}catch{}},[]);
  const toggleCompact=()=>setCompact(v=>{try{localStorage.setItem("calibre:compact-navigation",v?"0":"1");}catch{}return !v;});
  useEffect(()=>{setMoreOpen(false);setSearchOpen(false);setNewOpen(false);setLauncherQuery("");},[projectId]);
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
  const canEdit=role==="owner"||role==="editor";
  const active=nav.find(n=>n.id===selected);
  const goWorkspace=(item:WorkspaceItem)=>{const params={projectId};if(item.id==="audio"||item.id==="scenes"||item.id==="herbalist"||item.id==="alchemist"||item.id==="media"||item.id==="audit")void navigate({to:"/p/$projectId/lore",params,search:{studio:item.id}});else if(item.id==="lore")void navigate({to:"/p/$projectId/lore",params,search:{}});else void navigate({to:item.to,params});};


  return (
    <ReviewQueueProvider projectId={projectId}><WorldAuditProvider projectId={projectId} canEdit={canEdit}><FieldGuideProvider projectId={projectId}>
    <div className="material-workspace creative-workspace flex h-[100dvh] min-w-0 overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <aside className={cn("hidden shrink-0 flex-col overflow-y-auto border-r bg-sidebar/30 lg:flex",compact?"w-[68px]":"w-60")}>
        <div className={cn("flex items-center justify-between gap-1 pt-4",compact?"flex-col px-2":"px-4")}><Link to="/projects" aria-label="All worlds"><Brand small={compact}/></Link><Button size="icon" variant="ghost" aria-label={compact?"Expand navigation":"Collapse navigation"} title={compact?"Expand navigation":"Collapse navigation"} onClick={toggleCompact}>{compact?<PanelLeftOpen/>:<PanelLeftClose/>}</Button></div>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Switch project" className={cn("mt-4 flex min-h-11 items-center justify-between rounded-md border bg-background text-left text-sm hover:bg-sidebar-accent",compact?"mx-2 justify-center px-2":"mx-3 px-3")}>
            <span className={compact?"sr-only":"truncate font-medium"}>{project?.name ?? "…"}</span><ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            {projects?.map((p) => (
              <DropdownMenuItem key={p.id} onSelect={() => navigate({ to: "/p/$projectId", params: { projectId: p.id } })}>{p.name}</DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate({ to: "/projects" })}>All projects…</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" aria-label="Search your world" onClick={() => setSearchOpen(true)} className={cn("mt-3 h-11 gap-2 text-muted-foreground",compact?"mx-2 px-2":"mx-3 justify-start")}><Search className="h-4 w-4"/>{!compact&&<>Search your world <kbd className="ml-auto text-[10px] opacity-70">Ctrl K</kbd></>}</Button>
        <nav className={cn("mt-3 flex-1 space-y-3 pb-3",compact?"px-2":"px-3")} aria-label="Project navigation">
          {WORKSPACE_GROUPS.map(group => {
            const items = nav.filter(n => n.group === group);
            const opened=compact||workspaceGroupOpen(group,collapsedGroups,selected);
            const current=items.some(n=>n.id===selected);
            return items.length ? <div key={group} className="space-y-0.5">
              {group !== "Overview" && (compact?<div aria-hidden className="my-1 border-t"/>:<button type="button" disabled={current} aria-expanded={opened} className="flex w-full min-h-9 items-center justify-between gap-2 px-3 text-xs font-semibold text-muted-foreground text-left hover:text-foreground disabled:opacity-100" onClick={()=>setCollapsedGroups(old=>old.includes(group)?old.filter(g=>g!==group):[...old,group])}><span>{group}</span>{opened?<ChevronDown className="size-3.5"/>:<ChevronRight className="size-3.5"/>}</button>)}
              {opened&&items.map(n => <WorkspaceLink key={n.id} item={n} projectId={projectId} selected={selected === n.id} compact={compact} />)}
            </div> : null;
          })}
        </nav>
        <div className={cn("border-t",compact?"p-2":"p-3")}>
          {compact?<div className="grid gap-1"><Button variant="ghost" size="icon" title="All workspaces" aria-label="All workspaces" onClick={()=>setMoreOpen(true)}><LayoutGrid/></Button><Button variant="ghost" size="icon" asChild><Link to="/p/$projectId/settings" params={{projectId}} aria-label="Settings & export"><Settings/></Link></Button><Button variant="ghost" size="icon" aria-label="Sign out" onClick={signOut}><LogOut/></Button></div>:<>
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
          </div></>}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {!isAtlasMap?<header className="workspace-toolbar flex shrink-0 min-w-0 items-center gap-1.5 border-b bg-background/90 px-2 sm:px-4">
          <Link to="/projects" className="shrink-0 lg:hidden" aria-label="All projects"><Brand small/></Link>
          <button type="button" onClick={()=>setMoreOpen(true)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-accent/40" aria-label="Open workspace launcher"><div className="min-w-0"><p className="truncate text-[10px] text-muted-foreground">{project?.name??"World"}</p><p className="truncate text-sm font-medium">{active?.label??"Settings & export"}</p></div><ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground"/></button>
          {canEdit&&<Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Create lore entry" title="Create lore entry" onClick={()=>setNewOpen(true)}><Plus/></Button>}
          <Button variant="ghost" size="icon" aria-label="Search world" title="Search world" className="h-11 w-11 shrink-0" onClick={()=>setSearchOpen(true)}><Search/></Button>
          {canEdit&&<SparkActivityCentre key={projectId} projectId={projectId} compact/>}
          <div className="hidden sm:block"><FieldGuideButton variant="icon"/></div>
        </header>:canEdit?<div className="flex shrink-0 justify-end border-b bg-background/90 px-2"><SparkActivityCentre key={projectId} projectId={projectId} compact/></div>:null}
        <main id="workspace-main" className={cn("min-h-0 min-w-0 flex-1", isAtlasMap ? "overflow-hidden" : "overflow-y-auto overflow-x-hidden")}>
          <Outlet />
        </main>
        {/* Mobile tab bar */}
        <nav aria-label="Mobile project navigation" className={cn("relative z-40 flex shrink-0 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-[4px] lg:hidden", isAtlasMap && "hidden")}>
          {tabs.map(n => <WorkspaceLink key={n.id} item={n} projectId={projectId} selected={selected === n.id} mobile />)}
          <Button variant="ghost" onClick={() => setMoreOpen(true)} aria-label="All workspaces" aria-expanded={moreOpen} className={cn("h-auto min-h-12 min-w-0 flex-1 flex-col gap-0.5 rounded-none px-1 py-2 text-[11px]", (more.some(n => selected === n.id) || loc.pathname === `/p/${projectId}/settings`) ? "text-primary bg-accent" : "text-muted-foreground")}><LayoutGrid aria-hidden className="h-5 w-5" />Studios</Button>
        </nav>
      </div>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-2xl px-3 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader><SheetTitle>Creative workspaces</SheetTitle><SheetDescription>Jump to any part of your world.</SheetDescription></SheetHeader><Input className="mt-3 h-11" aria-label="Find a workspace" placeholder="Search studios and tools…" value={launcherQuery} onChange={e=>setLauncherQuery(e.target.value)}/>
          <div className="grid gap-1 p-2 pb-6">
            <FounderAccountBadge />
            {WORKSPACE_GROUPS.map(group => {
              const items = nav.filter(n => n.group === group && workspaceMatches(n,launcherQuery));
              return items.length ? <div key={group} className="space-y-0.5">
                <p className="eyebrow px-3 pt-2">{group}</p>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{items.map(n=><WorkspaceTile key={n.id} item={n} projectId={projectId} selected={selected===n.id} onClick={()=>{setMoreOpen(false);setLauncherQuery("");}}/>)}</div>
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
      <SearchPalette key={projectId} projectId={projectId} open={searchOpen} onOpenChange={setSearchOpen} workspaces={nav} onWorkspace={goWorkspace}/>
      {canEdit&&newOpen&&<NewEntryDialog key={projectId} projectId={projectId} open={newOpen} onOpenChange={setNewOpen}/>}
    </div>
    </FieldGuideProvider></WorldAuditProvider></ReviewQueueProvider>
  );
}
