import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { projectQuery } from "@/lib/ek/api";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { deleteProject, qk, useProject } from "@/lib/ek/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { deliverArtwork } from "@/lib/ek/artwork-download";
import { Collaborators } from "@/components/ek/Collaborators";
import { ImportPanel } from "@/components/ek/ImportPanel";
import { AiConnections } from "@/components/ek/AiConnections";
import { FeatureToggles } from "@/components/ek/ThemePicker";
import { usePrefs, useSavePrefs } from "@/lib/ek/prefs";
import { BACKUP_TABLES as TABLES, manuscriptText, toMarkdown } from "@/lib/ek/transfer";

export const Route = createFileRoute("/_authenticated/p/$projectId/settings")({
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(projectQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  head: () => ({ meta: [{"title": "Settings — Forge & Ink"}, {"name": "description", "content": "Manage your world project, calendar and exports."}, {"property": "og:title", "content": "Settings — Forge & Ink"}, {"property": "og:description", "content": "Manage your world project, calendar and exports."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: Settings,
});


function Settings() {
  const { projectId } = Route.useParams();
  const { data: project } = useProject(projectId);
  const { data: prefs } = usePrefs();
  const savePrefs = useSavePrefs();
  const [name, setName] = useState("");
  const [exporting, setExporting] = useState(false);
  const [preparedExport, setPreparedExport] = useState<Blob>();
  const qc = useQueryClient(); const navigate = useNavigate();
  useEffect(() => { if (project) setName(project.name); }, [project]);

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("projects").update({ name: name.trim() }).eq("id", projectId);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: qk.project(projectId) }); qc.invalidateQueries({ queryKey: qk.projects }); toast.success("Saved");
  }
  async function exportJson() {
    setExporting(true); setPreparedExport(undefined);
    try {
    const out: Record<string, unknown> = { schema: "forgeandink.project", schema_version: 2, exported_at: new Date().toISOString(), project };
    for (const t of TABLES) {
      const { data, error } = await supabase.from(t).select("*").eq("project_id", projectId).limit(10000);
      if (error) throw error;
      out[t] = data;
    }
    setPreparedExport(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    } catch (error) { toast.error((error as Error).message); }
    finally { setExporting(false); }
  }
  async function downloadJson() {
    if (!preparedExport) return;
    try { await deliverArtwork(preparedExport, `${(project?.name ?? "project").replace(/[^\w-]+/g, "-")}.everkindle.json`); }
    catch (error) { toast.error((error as Error).message); }
  }
  const slug = (project?.name ?? "project").replace(/[^\w-]+/g, "-");
  async function exportText(kind: "md" | "book") {
    try {
      let text: string;
      if (kind === "md") {
        const { data, error } = await supabase.from("lore_entries").select("id,name,type,summary,body_text,properties,tags").eq("project_id", projectId).order("name").limit(10000);
        if (error) throw error; text = toMarkdown(data);
      } else {
        const [b, c] = await Promise.all([supabase.from("manuscripts").select("id,title,synopsis,sort_order").eq("project_id", projectId), supabase.from("chapters").select("manuscript_id,title,content_text,sort_order").eq("project_id", projectId)]);
        if (b.error || c.error) throw b.error ?? c.error;
        if (!b.data.length) return toast.info("This world has no books yet.");
        text = manuscriptText(b.data, c.data);
      }
      await deliverArtwork(new Blob([text], { type: "text/markdown" }), `${slug}${kind === "md" ? ".codex" : ".manuscript"}.md`);
    } catch (error) { toast.error((error as Error).message); }
  }
  async function remove() {
    try {
      await deleteProject(projectId);
      qc.invalidateQueries({ queryKey: qk.projects });
      toast.success("Project deleted");
      navigate({ to: "/projects" });
    } catch (error) { toast.error((error as Error).message); }
  }
  return (
    <div className="mx-auto max-w-2xl space-y-10 px-5 py-8 md:px-10">
      <div><p className="eyebrow">Project</p><h1 className="mt-1 text-3xl font-semibold">Settings & export</h1></div>
      <form onSubmit={rename} className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" /><Button className="h-11" disabled={!name.trim()}>Rename</Button></form>
      <section className="space-y-3"><h2 className="text-xl font-semibold">Workspace sections</h2><p className="text-sm text-muted-foreground">Lore is always included. Choose which sections appear across your projects. Your existing work stays saved when a section is off and returns when you switch it on.</p>{prefs && <FeatureToggles value={prefs.features} disabled={savePrefs.isPending} onChange={(features) => savePrefs.mutate({ ...prefs, features }, { onError: () => toast.error("Couldn't save your sections") })} />}</section>
      {project && <Collaborators projectId={projectId} ownerId={project.owner_id} />}
      <section><h2 className="text-xl font-semibold">Export</h2>
        <p className="mt-1 text-sm text-muted-foreground">Download a full backup (lore, relationships, maps, overlays, calendars, eras, books and chapters) as versioned JSON with stable IDs. Map images stay in your private storage. Markdown export uses [[wikilinks]] for Obsidian.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" disabled={exporting || !project} onClick={exportJson}><Download className="mr-1.5 h-4 w-4" />{exporting ? "Preparing export…" : "Export project (JSON)"}</Button>{preparedExport && <Button onClick={downloadJson}><Download className="h-4 w-4" />Download JSON</Button>}
          <Button variant="secondary" onClick={() => exportText("md")}><Download className="mr-1.5 h-4 w-4" />Lore as Markdown</Button>
          <Button variant="secondary" onClick={() => exportText("book")}><Download className="mr-1.5 h-4 w-4" />Manuscripts</Button></div></section>
      <ImportPanel projectId={projectId} />
      <AiConnections />
      <section><h2 className="text-xl font-semibold">Danger zone</h2>
        <AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" className="mt-2 text-destructive"><Trash2 className="mr-1.5 h-4 w-4" />Delete project</Button></AlertDialogTrigger>
          <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {project?.name}?</AlertDialogTitle><AlertDialogDescription>All lore, maps and overlays in this project are permanently removed.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={remove}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></section>
    </div>
  );
}
