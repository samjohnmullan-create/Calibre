import {artworkMatchesPopulation} from "@/lib/ek/species-artwork-scope";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSignedUrl, type Property } from "@/lib/ek/api";
import { useLoreGallery } from "@/lib/ek/lore-gallery";
import { artworkSources } from "@/lib/ek/artwork-reference";
import { deliverArtwork, usePreparedArtwork } from "@/lib/ek/artwork-download";
import { raceLabel, raceResolvedProperties, readRaces, setRace } from "@/lib/ek/species-races";
import { readSpeciesVisuals } from "@/lib/ek/species-visual-library";
import { anatomyDiagramScope, readAnatomyCallouts, scientificSections, type AnatomyCallout, type ScientificPlate } from "@/lib/ek/species-scientific-plate";
import { renderScientificPlate } from "@/lib/ek/reference-sheet-render";
import { supabase } from "@/integrations/supabase/client";
import { AnatomyCallouts } from "@/components/ek/AnatomyCallouts";
import { EntrySection } from "@/components/ek/LoreDossier";
import { AnatomyDiagramGenerator } from "@/components/ek/AnatomyDiagramGenerator";

async function downloadIllustration(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from("project-files").download(path);
  if (error || !data) throw new Error("The selected artwork could not be downloaded.");
  return data;
}

export function SpeciesScientificView({ projectId, entryId, name, coverPath, properties, onBeforeGenerate, onCalloutsChange,subjectType="species" }: {
  projectId: string;
  entryId: string;
  name: string;
  coverPath: string | null;
  properties: Property[];
  subjectType?:"species"|"fauna";
  onBeforeGenerate?: () => Promise<void>;
  onCalloutsChange?: (path: string, callouts: AnatomyCallout[]) => void;
}) {
  const [lineageId, setLineageId] = useState("");
  const [editingCallouts, setEditingCallouts] = useState<string>();
  const [artwork, setArtwork] = useState<string | undefined>();
  const [includeReproduction, setIncludeReproduction] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const gallery = useLoreGallery(projectId, entryId);
  const lineages = subjectType==="species"?readRaces(properties):[];
  const lineage = lineages.find(item => item.id === lineageId);
  const approvals = readSpeciesVisuals(properties);
  const sources = artworkSources({ cover_path: coverPath, properties }, gallery.data ?? [])
    .filter(source => {
      const diagramScope = anatomyDiagramScope(source.path);
      return (diagramScope === undefined || diagramScope === (lineage?.id ?? "")) &&
        artworkMatchesPopulation(source.path,approvals.find(item=>item.path===source.path)?.raceId,lineage?.id??"");
    });
  const referencePaths = sources.filter(source => anatomyDiagramScope(source.path) === undefined);
  const apparentCover = !lineage && sources.some(source => source.path === coverPath) ? coverPath : undefined;
  const imagePath = sources.some(source => source.path === artwork) ? artwork : artwork === undefined ? apparentCover : undefined;
  const { data: preview, isError: previewFailed } = useSignedUrl(imagePath ?? null);
  const prepared = usePreparedArtwork(imagePath ?? undefined, downloadIllustration);
  const selectedProperties = lineage ? raceResolvedProperties(properties, setRace([], lineage)) : properties;
  const isDiagram = !!imagePath && anatomyDiagramScope(imagePath) !== undefined;
  const draftSections = scientificSections(selectedProperties, false,subjectType);
  const plate: ScientificPlate = {
    name: name.trim() || "Unnamed species",
    subject: lineage?.name ?? (subjectType==="fauna"?"Creature overview":"Species overview"),
    illustrationLabel: isDiagram ? sources.find(source => source.path === imagePath)?.label : undefined,
    callouts: imagePath && isDiagram ? readAnatomyCallouts(properties, imagePath) : [],
    sections: includeReproduction&&subjectType==="species" ? scientificSections(selectedProperties, true,subjectType) : draftSections,
  };
  const canExport = !exporting && (!!plate.sections.length || !!imagePath) && (!imagePath || !!prepared?.value);

  async function exportPlate() {
    if (!canExport) return;
    setExporting(true);
    setExportError("");
    try {
      const blob = await renderScientificPlate(plate, prepared?.value);
      const filename = [plate.name, lineage?.name, "anatomy"].filter(Boolean).join("-")
        .replace(/[^\p{L}\p{N}-]+/gu, "-").slice(0, 120);
      await deliverArtwork(blob, filename + ".png");
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not export the anatomy plate.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border bg-card p-3 sm:p-5" aria-labelledby="species-scientific-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="species-scientific-title" className="font-display text-2xl">Scientific View</h2>
          <p className="text-sm text-muted-foreground">Build a scientific anatomy plate from recorded traits and a diagram or existing artwork.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onBeforeGenerate && <AnatomyDiagramGenerator projectId={projectId} entryId={entryId} lineageId={lineage?.id}
            subject={lineage ? plate.name + " · " + lineage.name : plate.name} sources={referencePaths}
            preferredPath={imagePath ?? ""} sections={draftSections} onBeforeGenerate={onBeforeGenerate} onApproved={(path, callouts) => {
              if (callouts.length) onCalloutsChange?.(path, callouts);
              setArtwork(path);
            }} />}
          <Button type="button" variant="outline" size="sm" disabled={!canExport} onClick={() => void exportPlate()}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />} Export PNG
          </Button>
        </div>
      </div>
      <fieldset disabled={exporting} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {lineages.length > 0 && <label className="block min-w-0 text-sm font-medium">
          {raceLabel(properties)}
          <select className="mt-1 w-full rounded-md border bg-background p-2" value={lineage?.id ?? ""} onChange={event => {
            setLineageId(event.target.value);
            setArtwork(undefined);
            setExportError("");
          }}>
            <option value="">Species overview</option>
            {lineages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        <label className="block min-w-0 text-sm font-medium">
          Illustration
          <select className="mt-1 w-full rounded-md border bg-background p-2" value={imagePath ?? ""} onChange={event => {
            setArtwork(event.target.value);
            setExportError("");
          }}>
            <option value="">Facts only</option>
            {sources.map((item, index) => <option key={item.path} value={item.path}>{index + 1}. {item.label}</option>)}
          </select>
        </label>
        {subjectType==="species"&&<label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={includeReproduction} onChange={event => setIncludeReproduction(event.target.checked)} /> Include reproductive anatomy and development
        </label>}
      </fieldset>
      {(exportError || prepared?.error || gallery.isError) && <p role="alert" className="text-sm text-destructive">
        {exportError || prepared?.error || "Gallery artwork could not be loaded."}
      </p>}
      <article className="overflow-hidden rounded-xl border bg-background">
        <header className="border-b bg-muted/40 p-4 sm:p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Anatomy plate</p>
          <h3 className="break-words font-display text-2xl">{plate.name}</h3>
          <p className="break-words text-sm text-muted-foreground">{plate.subject}</p>
        </header>
        {imagePath && <figure className="border-b bg-muted/20 p-3 sm:p-5">
          {preview
            ? <AnatomyCallouts key={imagePath} src={preview} alt={plate.name + " reference artwork"} callouts={plate.callouts ?? []}
              sections={draftSections} onChange={editingCallouts === imagePath && onCalloutsChange ? labels => onCalloutsChange(imagePath, labels) : undefined} />
            : <p role="status" className="text-sm text-muted-foreground">{previewFailed ? "Artwork preview unavailable." : "Loading illustration…"}</p>}
          {plate.illustrationLabel && <figcaption className="mt-2 flex flex-wrap items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            {plate.illustrationLabel}
            {preview && onCalloutsChange && <Button type="button" size="sm" variant="outline" aria-pressed={editingCallouts === imagePath} onClick={() => setEditingCallouts(current => current === imagePath ? undefined : imagePath)}>
              {editingCallouts === imagePath ? "Done editing labels" : "Edit labels"}
            </Button>}
          </figcaption>}
        </figure>}
        {plate.sections.length
          ? <div className="space-y-5 p-4 sm:p-5">
            {plate.sections.map(section => <EntrySection key={section.title} title={section.title}>
              <dl className="grid gap-2 sm:grid-cols-2">
                {section.facts.map(fact => <div key={fact.label} className="min-w-0 rounded-md border p-2.5">
                  <dt className="text-xs font-medium text-muted-foreground">{fact.label}</dt>
                  {fact.value && <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm">{fact.value}</dd>}
                  {fact.notes && <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-muted-foreground">{fact.notes}</dd>}
                </div>)}
              </dl>
            </EntrySection>)}
          </div>
          : <p className="p-4 text-sm text-muted-foreground">Add anatomy or measurements in the original lore record to fill this plate.</p>}
      </article>
    </section>
  );
}
