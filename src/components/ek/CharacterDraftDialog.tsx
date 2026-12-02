import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { getCharacterDraftJob, discardCharacterDraftJob } from "@/lib/ek/ai/character-draft-queue.functions";
import { CULTURE_SECTIONS } from "@/lib/ek/culture";
import { characterDraftJobsKey } from "@/lib/ek/character-draft-queue";
import { draftCharacter } from "@/lib/ek/ai/character-draft.functions";
import { downscale } from "@/lib/ek/ai/map-gen-client";
import { useInvalidateLore, useLoreIndex, useSignedUrl, type LoreEntry } from "@/lib/ek/api";
import { artworkSources, isWorldArtworkPath, type ArtworkSource } from "@/lib/ek/artwork-reference";
import {
  applyCharacterSuggestions, CHARACTER_DRAFT_BRIEF_LIMIT, CHARACTER_DRAFT_IMAGE_LIMIT,
  type CharacterDraftMode, type CharacterSuggestion,
} from "@/lib/ek/character-draft";
import { useLoreGallery } from "@/lib/ek/lore-gallery";
import { setSpeciesLink } from "@/lib/ek/visual-lore";
import { extractText } from "./LoreEditor";
import { useReviewQueue } from "./ReviewQueue";
import { SparkButton } from "./SparkButton";
import { useTemplate } from "./TypeBlueprint";

type ExistingCharacter = {
  id: string;
  coverPath: string | null;
  beforeDraft: () => Promise<void>;
  apply: (mode: "fill" | "revise", suggestions: CharacterSuggestion[], updatedAt: string) => Promise<void>;
};
type LocalImage = { name: string; dataUrl: string };

function GalleryChoice({ source, picked, disabled, onChange }: {
  source: ArtworkSource; picked: boolean; disabled: boolean; onChange: () => void;
}) {
  const { data: url } = useSignedUrl(source.path);
  return <button type="button" aria-pressed={picked} disabled={disabled} onClick={onChange}
    className="w-24 shrink-0 rounded-md border bg-background p-1 text-xs aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary disabled:opacity-50">
    {url ? <img src={url} alt="" className="mb-1 aspect-square w-full rounded object-cover" loading="lazy" />
      : <span className="mb-1 block aspect-square rounded bg-muted" />}
    <span className="block truncate" title={source.label}>{source.label}</span>
  </button>;
}

async function prepareImage(blob: Blob) {
  if (blob.size > 25 * 1024 * 1024) throw new Error("Choose an image smaller than 25 MB.");
  const url = URL.createObjectURL(blob);
  try {
    const image = await downscale(url, 900);
    if (!image.startsWith("data:image/jpeg;base64,")) throw new Error();
    return image;
  } catch {
    throw new Error("This image could not be read. Choose a PNG, JPG or WebP image.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function CharacterDraftDialog({ projectId, existing, initialName = "", initialBrief = "", jobId, onClose, onQueued }: {
  projectId: string; existing?: ExistingCharacter; initialName?: string; initialBrief?: string;
  jobId?: string; onClose: () => void; onQueued?: () => void;
}) {
  const [mode, setMode] = useState<CharacterDraftMode>(existing ? "fill" : "create");
  const [name, setName] = useState(initialName.slice(0, 150));
  const [brief, setBrief] = useState(initialBrief.slice(0, CHARACTER_DRAFT_BRIEF_LIMIT));
  const [speciesId, setSpeciesId] = useState("");
  const [galleryPaths, setGalleryPaths] = useState<string[]>([]);
  const [uploads, setUploads] = useState<LocalImage[]>([]);
  const [showGallery, setShowGallery] = useState(false);
  const [galleryLimit, setGalleryLimit] = useState(12);

  const [selected, setSelected] = useState<string[]>([]);
  const seen = useRef(new Set<string>());
  const [editing, setEditing] = useState<string>();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [retryFields, setRetryFields] = useState<string[]>([]);
  const [retryBrief, setRetryBrief] = useState("");
  const [working, setWorking] = useState<"images" | "draft" | "save" | "retry">();
  const [error, setError] = useState("");
  const qc = useQueryClient();
  const { owner } = useReviewQueue();
  const invalidate = useInvalidateLore(projectId);
  const navigate = useNavigate();
  const generate = useServerFn(draftCharacter);
  const loadDraft = useServerFn(getCharacterDraftJob);
  const discardDraft = useServerFn(discardCharacterDraftJob);
  const job = useQuery({
    queryKey: ["character-draft", owner, projectId, jobId], enabled: !!jobId && !!owner,
    queryFn: () => loadDraft({ data: { projectId, id: jobId! } }),
    refetchInterval: (query) => query.state.data?.status === "running" ? 5000 : false,
    staleTime: 0,
    gcTime: 0,
  });
  const queued = job.data?.entryId === (existing?.id ?? null) ? job.data : null;
  const response = queued?.result;
  const suggestions = response?.suggestions ?? [];
  const approvedMode = queued?.details.mode ?? mode;
  const approvedName = queued?.details.name ?? name;
  const approvedSpeciesId = queued?.details.speciesId ?? speciesId;
  useEffect(() => {
    if (!response) return;
    const additions = response.suggestions.filter(({ id, before, memory }) => !seen.current.has(id) && !before.trim() && !memory).map(({ id }) => id);
    seen.current = new Set(response.suggestions.map(({ id }) => id));
    if (additions.length) setSelected((current) => [...current, ...additions]);
  }, [response]);
  function refreshJobs() {
    void qc.invalidateQueries({ queryKey: characterDraftJobsKey(projectId, owner) });
    void qc.invalidateQueries({ queryKey: ["coins", "wallet"] });
  }

  async function clearJob() {
    if (!jobId) return;
    await discardDraft({ data: { projectId, id: jobId } }).catch(() => {
      toast.error("The draft could not be removed from Spark Activity.");
    });
    refreshJobs();
  }
  const lore = useLoreIndex(projectId, !existing);
  const template = useTemplate(projectId, "character");
  const gallery = useLoreGallery(projectId, existing?.id ?? "", !!existing);
  const species = (lore.data ?? []).filter((entry) => entry.type === "species");
  const references = existing ? artworkSources({ cover_path: existing.coverPath }, gallery.data)
    .filter(({ path }) => isWorldArtworkPath(projectId, path)) : [];
  const imageCount = galleryPaths.length + uploads.length;
  const chosen = suggestions.filter(({ id }) => selected.includes(id))
    .map((item) => {
      const value = edits[item.id];
      if (value === undefined) return item;
      return item.memory ? { ...item, value, memory: { ...item.memory, account: value } } : { ...item, value };
    });
  const remaining = response?.remaining ?? response?.unfilled.map((label) => ({ id: "legacy:" + label, label,
    section: CULTURE_SECTIONS.find(({ fields }) => fields.some(({ key }) => key === label))?.label })) ?? [];
  const fieldGroups = new Map<string, typeof remaining>();
  for (const field of remaining) {
    const section = field.section ?? "Other attributes";
    const group = fieldGroups.get(section);
    if (group) group.push(field);
    else fieldGroups.set(section, [field]);
  }
  const retryIds = remaining.filter(({ id }) => retryFields.includes(id)).map(({ id }) => id);
  const retryRunning = queued?.status === "running";
  const reviewLocked = !!working || retryRunning;
  const needsName = !existing && !approvedName.trim() && !selected.includes("name");

  function clearSuggestions() {
    setSelected([]);
    setError("");
  }

  async function attach(files: FileList) {
    const accepted = Array.from(files).slice(0, CHARACTER_DRAFT_IMAGE_LIMIT - imageCount);
    if (!accepted.length) return;
    clearSuggestions();
    setWorking("images");
    try {
      setUploads([...uploads, ...await Promise.all(accepted.map(async (file) => ({ name: file.name, dataUrl: await prepareImage(file) })))]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the selected images.");
    } finally {
      setWorking(undefined);
    }
  }

  async function requestDraft() {
    if (working || (mode === "revise" && !brief.trim())) return;
    clearSuggestions();
    setWorking("draft");
    try {
      await existing?.beforeDraft();
      const galleryImages = await Promise.all(galleryPaths.map(async (path) => {
        const { data, error } = await supabase.storage.from("project-files").download(path);
        if (error || !data) throw new Error("A selected gallery image could not be loaded.");
        return prepareImage(data);
      }));
      const result = await generate({ data: { projectId, entryId: existing?.id, mode, name, brief,
        speciesId: speciesId || undefined, images: [...galleryImages, ...uploads.map((upload) => upload.dataUrl)] } });
      if (!result.ok) throw new Error(result.error);
      toast.success("Character draft queued", { description: "Open Spark Activity to review it when it’s ready." });
      (onQueued ?? onClose)();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Spark couldn't draft this character.");
    } finally {
      refreshJobs();
      setWorking(undefined);
    }
  }

  async function retrySelectedFields() {
    if (reviewLocked || !jobId || !queued || !retryIds.length) return;
    setWorking("retry");
    setError("");
    try {
      const result = await generate({ data: { projectId, mode: approvedMode, brief: retryBrief,
        retry: { id: jobId, expectedAt: queued.startedAt, fieldIds: retryIds } } });
      if (!result.ok) throw new Error(result.error);
      toast.success("Selected attributes queued");
      setRetryFields([]);
      setRetryBrief("");
      await job.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not queue the selected attributes.");
    } finally {
      refreshJobs();
      setWorking(undefined);
    }
  }

  async function approve() {
    if (reviewLocked || !chosen.length || needsName) return;
    setWorking("save");
    setError("");
    try {
      if (existing && approvedMode !== "create") {
        if (!response?.updatedAt) throw new Error("This draft could not be matched to the saved character. Generate it again.");
        await existing.apply(approvedMode, chosen, response.updatedAt);
        await clearJob();
        onClose();
        return;
      }
      const selectedSpecies = species.find(({ id }) => id === approvedSpeciesId);
      if (approvedSpeciesId && !selectedSpecies) throw new Error("The species selected for this draft could not be found.");
      const draft = applyCharacterSuggestions({
        name: approvedName.trim(), type: "character", summary: null, body: null,
        properties: setSpeciesLink([], selectedSpecies ?? null),
      }, "create", chosen, selectedSpecies, template.data ?? []);
      if (!jobId) throw new Error("Open this draft from Spark Activity before saving.");
      const created = await supabase.from("lore_entries").insert({
        id: jobId, project_id: projectId, type: "character", name: draft.name, summary: draft.summary,
        properties: draft.properties, body: draft.body as LoreEntry["body"], body_text: extractText(draft.body),
      }).select("id").single();
      if (created.error?.code === "23505") {
        const prior = await supabase.from("lore_entries").select("id")
          .eq("project_id", projectId).eq("id", jobId).eq("type", "character").maybeSingle();
        if (prior.error || !prior.data) throw new Error(created.error.message);
      } else if (created.error || !created.data) {
        throw new Error(created.error?.message ?? "Could not create the character.");
      }
      await clearJob();
      invalidate();
      onClose();
      void navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: jobId } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this character.");
    } finally {
      setWorking(undefined);
    }
  }

  const label = mode === "create" ? "Queue character draft" : "Queue suggestions";
  return <Dialog open onOpenChange={(open) => { if (!open && !working) onClose(); }}>
    <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="font-display">{existing ? "Character Spark" : "New character with Spark"}</DialogTitle>
        <DialogDescription>Guide Spark with a brief, images, or both. Review and choose what to save.</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {!jobId && <>{existing ? <div className="flex flex-wrap gap-2" role="group" aria-label="Draft mode">
          {(["fill", "revise"] as const).map((choice) => <Button key={choice} type="button" size="sm"
            variant={choice === mode ? "secondary" : "outline"} aria-pressed={choice === mode} disabled={!!working}
            onClick={() => { if (choice !== mode) { setMode(choice); clearSuggestions(); } }}>
            {choice === "fill" ? "Fill blanks" : "Suggest changes"}
          </Button>)}
        </div> : <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Name (optional)
            <Input value={name} maxLength={150} disabled={!!working} placeholder="Let Spark name them"
              className="mt-1" onChange={(event) => { setName(event.target.value); clearSuggestions(); }} />
          </label>
          {species.length > 0 && <label className="text-sm">Existing species (optional)
            <select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={speciesId} disabled={!!working}
              onChange={(event) => { setSpeciesId(event.target.value); clearSuggestions(); }}>
              <option value="">Choose later</option>
              {species.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>}
        </div>}
        <label className="block text-sm">Direction {mode === "revise" ? "" : "(optional)"}
          <Textarea value={brief} maxLength={CHARACTER_DRAFT_BRIEF_LIMIT} rows={3} disabled={!!working} className="mt-1"
            placeholder={mode === "revise" ? "Give her a former life as a smuggler and make her more guarded around strangers."
              : "An exiled harbour pilot who lies about why the lighthouse went dark."}
            onChange={(event) => { setBrief(event.target.value); clearSuggestions(); }} />
        </label>
        <fieldset className="min-w-0 space-y-2 rounded-md border p-3" disabled={!!working}>
          <legend className="px-1 text-sm font-medium">Image references ({imageCount}/{CHARACTER_DRAFT_IMAGE_LIMIT})</legend>
          {existing && references.length > 0 && <>
            <Button type="button" variant="outline" size="sm" aria-expanded={showGallery} onClick={() => setShowGallery(!showGallery)}>
              {showGallery ? "Hide character artwork" : "Choose character artwork"}
            </Button>
            {!showGallery && galleryPaths.length > 0 && <span className="ml-2 text-xs text-muted-foreground">{galleryPaths.length} selected</span>}
            {showGallery && <div className="flex gap-2 overflow-x-auto pb-1">
              {references.filter(({ path }, index) => index < galleryLimit || galleryPaths.includes(path)).map((source) => <GalleryChoice key={source.path} source={source} picked={galleryPaths.includes(source.path)}
                disabled={imageCount >= CHARACTER_DRAFT_IMAGE_LIMIT && !galleryPaths.includes(source.path)}
                onChange={() => {
                  setGalleryPaths(galleryPaths.includes(source.path) ? galleryPaths.filter((path) => path !== source.path) : [...galleryPaths, source.path]);
                  clearSuggestions();
                }} />)}
            </div>}
            {showGallery && references.length > galleryLimit && <Button type="button" size="sm" variant="ghost"
              onClick={() => setGalleryLimit(galleryLimit + 12)}>Show more images</Button>}
          </>}
          <label className="block text-xs">Upload PNG, JPG or WebP
            <Input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={imageCount >= CHARACTER_DRAFT_IMAGE_LIMIT}
              className="mt-1 h-auto min-h-9 text-xs" onChange={(event) => {
                if (event.currentTarget.files) void attach(event.currentTarget.files);
                event.currentTarget.value = "";
              }} />
          </label>
          {uploads.length > 0 && <ul className="flex flex-wrap gap-2">
            {uploads.map((image, index) => <li key={index} className="space-y-1 rounded border p-1">
              <img src={image.dataUrl} alt={image.name} className="h-14 w-14 rounded object-cover" />
              <button type="button" aria-label={"Remove " + image.name} className="text-xs underline"
                onClick={() => { setUploads(uploads.filter((_, i) => i !== index)); clearSuggestions(); }}>Remove</button>
            </li>)}
          </ul>}
          {imageCount > 0 && <p className="text-xs text-muted-foreground">Spark sends the selected images to Qwen as visual references for details like clothing and markings.</p>}
        </fieldset>
        <SparkButton type="button" actions={["write"]} onClick={() => void requestDraft()}
          disabled={!!working || (mode === "revise" && !brief.trim())}>{working === "draft" ? "Queuing…" : label}</SparkButton>
        {working === "images" && <p role="status" className="text-sm">Preparing images…</p>}
        </>}
        {jobId && job.isPending && <p role="status">Loading your draft…</p>}
        {jobId && job.isError && <p role="alert">Could not load the draft. <Button variant="ghost" onClick={() => void job.refetch()}>Retry</Button></p>}
        {jobId && job.isSuccess && !queued && <p role="status">This draft is no longer available.</p>}
        {queued?.status === "running" && <p role="status">Spark is working. You can close this window and come back through Spark Activity.</p>}
        {queued?.status === "failed" && <p role="alert">{queued.error || "Spark could not finish this draft."}</p>}
        {queued?.status === "ready" && queued.error && <p role="alert" className="text-sm text-destructive">{queued.error}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {suggestions.length > 0 && <section className="space-y-2 border-t pt-3" aria-label="Review character draft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Review draft · {selected.length} selected</h3>
            <Button type="button" variant="ghost" size="sm" disabled={reviewLocked}
              onClick={() => setSelected(selected.length === suggestions.length ? [] : suggestions.map(({ id }) => id))}>
              {selected.length === suggestions.length ? "Clear selection" : "Select all"}
            </Button>
          </div>
          {remaining.length > 0 && <details className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer">{remaining.length} attributes still blank</summary>
            <fieldset className="mt-3 min-w-0 space-y-3" disabled={reviewLocked}>
              {[...fieldGroups].map(([section, fields]) => {
                const ids = fields.map(({ id }) => id);
                const all = ids.every((id) => retryFields.includes(id));
                return <div key={section} className="rounded border p-2">
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" checked={all} onChange={() => setRetryFields((current) =>
                      all ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])])} />
                    {section} ({fields.length})
                  </label>
                  <div className="mt-1 grid gap-1 pl-5 sm:grid-cols-2">
                    {fields.map(({ id, label }) => <label key={id} className="flex items-center gap-2">
                      <input type="checkbox" checked={retryFields.includes(id)} onChange={(event) =>
                        setRetryFields((current) => event.target.checked ? [...current, id] : current.filter((key) => key !== id))} />
                      {label}
                    </label>)}
                  </div>
                </div>;
              })}
              <label className="block">Retry direction (optional)
                <Textarea rows={2} maxLength={CHARACTER_DRAFT_BRIEF_LIMIT} value={retryBrief}
                  onChange={(event) => setRetryBrief(event.target.value)} className="mt-1"
                  placeholder="She grew up on the coast and avoids meat." />
              </label>
              <SparkButton type="button" actions={["write"]} disabled={reviewLocked || !retryIds.length} onClick={() => void retrySelectedFields()}>
                {working === "retry" ? "Queuing…" : `Retry selected attributes (${retryIds.length})`}
              </SparkButton>
            </fieldset>
          </details>}
          {suggestions.map(({ id, label, before, value, memory }) => <div key={id} className="rounded-md border p-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <label className="flex min-w-0 items-start gap-3 font-medium">
                <input type="checkbox" className="mt-1 size-4 shrink-0" checked={selected.includes(id)} disabled={reviewLocked}
                  onChange={() => setSelected(selected.includes(id) ? selected.filter((key) => key !== id) : [...selected, id])} />
                {label}
              </label>
              <Button type="button" size="sm" variant="ghost" disabled={reviewLocked} aria-label={editing === id ? "Done editing " + label : "Edit " + label}
                onClick={() => setEditing(editing === id ? undefined : id)}>{editing === id ? "Done" : "Edit"}</Button>
            </div>
            <div className="ml-7 min-w-0 [overflow-wrap:anywhere]">
              {before && <span className="mt-1 block whitespace-pre-wrap text-muted-foreground">Current · {before}</span>}
              {editing === id ? <Textarea aria-label={"Suggested " + label} maxLength={memory ? 1600 : id === "name" ? 150 : id === "story" ? 4000 : id === "summary" ? 600 : 2000}
                rows={3} disabled={reviewLocked} value={edits[id] ?? memory?.account ?? value}
                onChange={(event) => setEdits((current) => ({ ...current, [id]: event.target.value }))} />
                : <span className="mt-1 block whitespace-pre-wrap">{id in edits ? "Edited · " : before ? "Suggested · " : ""}{memory && id in edits ? [edits[id], memory.emotion && "Emotion · " + memory.emotion, memory.effect && "Lasting effect · " + memory.effect].filter(Boolean).join("\n") : edits[id] ?? value}</span>}
              {memory && <span className="mt-1 block text-xs text-muted-foreground">
                {[memory.year !== undefined ? `Year ${memory.year}` : undefined, memory.age !== undefined ? `Age ${memory.age}` : undefined,
                  memory.eventId ? "Linked to a world event" : undefined, memory.private ? "Private memory" : undefined].filter(Boolean).join(" · ")}
              </span>}
            </div>
          </div>)}
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background py-2">
            <Button type="button" variant="outline" disabled={!!working} onClick={onClose}>Cancel</Button>
            <Button type="button" disabled={reviewLocked || !chosen.length || needsName || chosen.some(({ value }) => !value.trim())} onClick={() => void approve()}>
              {working === "save" ? "Saving…" : existing ? "Apply selected" : "Create character"}
            </Button>
          </div>
        </section>}
      </div>
    </DialogContent>
  </Dialog>;
}
