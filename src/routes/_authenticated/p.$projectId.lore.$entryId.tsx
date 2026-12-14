import {TokenCircle} from "@/components/ek/TokenCircle";
import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import {CommerceForge} from "@/components/ek/CommerceForge";
import {commerceTypes} from "@/lib/ek/domain-connections";
import {SpecimenCatalogue} from "@/components/ek/SpecimenCatalogue";
import {DomainForge} from "@/components/ek/DomainForge";
import {HerbalistFieldGuide} from "@/components/ek/NaturalForge";
import {IngredientLoreSummary} from "@/components/ek/IngredientLoreSummary";
import {CreatureMaterials} from "@/components/ek/IngredientProfileTools";
import {productSnapshotStatus,readIngredientProfile} from "@/lib/ek/ingredient-profile";
import {readPreparation,preparationSelections} from "@/lib/ek/natural-forge";
import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from "@/components/ui/dropdown-menu";
import {LanguageForge} from "@/components/ek/LanguageForge";
import {CulturalDossier} from "@/components/ek/CulturalDossier";
import {GroupConversation} from "@/components/ek/GroupConversation";
import {CharacterLifeTimeline} from "@/components/ek/CharacterLifeTimeline";
import {LoreDateEditor} from "@/components/ek/LoreDateEditor";
import {calendarForRealm} from "@/lib/ek/chronology";
import {formatSpan,formatYear,type YearFormat} from "@/lib/ek/calendar";
import {EventImpactPanel} from "@/components/ek/EventImpactPanel";
import {applyEventImpact,type ImpactReview} from "@/lib/ek/event-impact";
import {CharacterAttitudes} from "@/components/ek/CharacterAttitudes";
import {entryStudioActions,type EntryStudioAction} from "@/lib/ek/studio-handoff";
import { useReviewQueue } from "@/components/ek/ReviewQueue";
import { parseSparkActivity, type SparkActivityTool, type ReferenceSheetLaunch } from "@/lib/ek/spark-activity";
import { WorkspaceEditorHeader } from "@/components/ek/WorkspaceEditorHeader";
import { MUSIC_KEY, SONG_PLAN_KEY, readMusicBrief, readSongPlan } from "@/lib/ek/music-forge";
import { SOUND_KEY, readSoundBrief, SOUND_LABELS } from "@/lib/ek/sound-forge";
import { revealEntrySection } from "@/components/ek/WorkspaceSections";
import { SparkEntryToolkit,type SparkEntryTool } from "@/components/ek/SparkEntryToolkit";
import { LoreWorkspaceNav, LoreWorkspaceFooter } from "@/components/ek/LoreWorkspaceNav";
import { lorePageForSection, loreWorkspacePages, resolveLoreWorkspacePage, type LoreWorkspacePageId } from "@/lib/ek/lore-workspace";
import { WardrobePanel } from "@/components/ek/WardrobePanel";
import { CANON_STATES, CANON_LABELS, canonState, setCanonState, type CanonState } from "@/lib/ek/canon-status";
import { appendApprovedDiscovery } from "@/lib/ek/conversation-discoveries";
import { CharacterVoice } from "@/components/ek/CharacterVoice";
import { CharacterConversation } from "@/components/ek/CharacterConversation";
import { CharacterPersonality } from "@/components/ek/CharacterPersonality";
import { CharacterKnowledge } from "@/components/ek/CharacterKnowledge";
import { CharacterMemories } from "@/components/ek/CharacterMemories";
import { SceneStudio } from "@/components/ek/SceneStudio";
import type { ReviewArea } from "@/lib/ek/review-extras";
import { SpeciesCreator } from "@/components/ek/SpeciesCreator";
import { SpeciesScientificView } from "@/components/ek/SpeciesScientificView";
import { setAnatomyCallouts } from "@/lib/ek/species-scientific-plate";
import { AnatomicalMarkingEditor } from "@/components/ek/AnatomicalMarkingEditor";
import { SmartWardrobeLibrary, WardrobeAssetDetails } from "@/components/ek/SmartWardrobeLibrary";
import { wardrobeAssetKind } from "@/lib/ek/smart-wardrobe";
import { CharacterEvolutionPanel } from "@/components/ek/CharacterEvolutionPanel";
import { BloodlineDesigner } from "@/components/ek/BloodlineDesigner";
import { CharacterLineagePanel } from "@/components/ek/CharacterLineagePanel";
import { VisualDNAPanel } from "@/components/ek/VisualDNAPanel";
import { SpeciesVisualLibrary } from "@/components/ek/SpeciesVisualLibrary";
import { allowedSpeciesOptions, speciesTraitHidden, speciesChoiceIsSingle } from "@/lib/ek/species-races";
import { artworkSpec } from "@/lib/ek/archetypes";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Star, Trash2, ImagePlus, History, Check, Loader2, AlertCircle, X, EyeOff, BookOpenText, PencilLine } from "lucide-react";
import type { JSONContent } from "@tiptap/react";
import { supabase } from "@/integrations/supabase/client";
import { qk, entryQuery, loreIndexQuery, useInvalidateLore, useLoreIndex, useRelationships, useMyRole, useSignedUrl, useRealms, type LoreEntry, type Property, ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES } from "@/lib/ek/api";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { typeDef } from "@/lib/ek/lore-types";
import { loreDeleteAction } from "@/lib/ek/lore-delete-action";
import { RESOURCES, resourcesOf, toggleResource } from "@/lib/ek/economy";
import { BannerCreator } from "@/components/ek/BannerCreator";
import { TokenCreator } from "@/components/ek/TokenCreator";
import { isTokenProperty, tokenPath, tokenProperties, tokenStyle } from "@/lib/ek/token";
import { BANNER_GROUPS, bannerPath, isBannerProperty } from "@/lib/ek/banner";
import { LoreEditor, extractMentions, extractText } from "@/components/ek/LoreEditor";
import { GenerationIntelligence } from "@/components/ek/GenerationIntelligence";
import { SpeciesIdentityPanel } from "@/components/ek/SpeciesIdentityPanel";
import { SPECIES_QUESTION_KEYS } from "@/lib/ek/species-questionnaire";
import {loreFact,loreProperties, CHARACTER_FIELDS, selectedSpeciesId, withSpeciesDefaults, inheritedSpeciesFacts } from "@/lib/ek/visual-lore";
import { CultureBlueprint, FigureCreator } from "@/components/ek/CultureBlueprint";
import { BiomePicker } from "@/components/ek/BiomePicker";
import { CharacterDraftDialog } from "@/components/ek/CharacterDraftDialog";
import { applyCharacterSuggestions, type CharacterSuggestion } from "@/lib/ek/character-draft";
import { LoreReviewPanel } from "@/components/ek/LoreReviewPanel";
import {reviewSnapshot} from "@/lib/ek/review-queue";
import {approvePopulationVisual,populationGallery} from "@/lib/ek/species-group-artwork";
import {readSpeciesVisuals,setSpeciesVisuals} from "@/lib/ek/species-visual-library";
import {groupDraftBasis} from "@/lib/ek/species-group-draft";
import { CULTURE_TYPES, CULTURE_SECTIONS, FIGURE_KEY, isCultureProperty } from "@/lib/ek/culture";
import { isClothingProperty, outfitPath } from "@/lib/ek/clothing";
import { RelationshipsPanel } from "@/components/ek/RelationshipsPanel";
import { LinkedLoreFields } from "@/components/ek/LinkedLoreFields";
import { linkedFieldDefinitions,resolveLinkedFacts,linkedDossierProperties } from "@/lib/ek/linked-lore-fields";
import { setProp } from "@/lib/ek/blueprints";
import { TypeSelect } from "@/components/ek/TypeSelect";
import { TypeBlueprint, useTemplate , SaveCustomFieldsTemplate} from "@/components/ek/TypeBlueprint";
import { DeepDivePacks } from "@/components/ek/DeepDivePacks";
import { isDeepProperty, packsFor, resolvedDeepProperties } from "@/lib/ek/deep-dive";
import { templateFields } from "@/lib/ek/blueprints";
import { repeatedLoreFields,removeIdenticalLoreFields,specialistEditorKeys, genericEditorFields, speciesQuestionOwnsField, splitCharacterCultureSections } from "@/lib/ek/lore-editor-fields";
import { TraitChecklist } from "@/components/ek/TraitChecklist";
import { cultureSectionIds, traitGroupsFor } from "@/lib/ek/traits";
import { BODY_FORM_KEY, hasBodyForm, isHumanoid, type EntryShape } from "@/lib/ek/archetypes";
import { BIOME_KEYS } from "@/lib/ek/climate";
import { CharacterIdentitySheet } from "@/components/ek/CharacterIdentitySheet";
import { CharacterAppearanceNotes } from "@/components/ek/CharacterAppearanceNotes";
import { detachGalleryPaths } from "@/lib/ek/gallery-cleanup";
import { setIdentityValue } from "@/lib/ek/character-identity";
import { ArtworkCreator } from "@/components/ek/ArtworkCreator";
import { LoreGallery } from "@/components/ek/LoreGallery";
import { galleryKey } from "@/lib/ek/lore-gallery";
import { TagEditor } from "@/components/ek/TagEditor";
import { EntryPoints, EntryAtlasFacts } from "@/components/ek/EntryPoints";
import { BodyFormPicker, DossierVitals, EntryBreadcrumbs, EntrySection, ReaderFacts } from "@/components/ek/LoreDossier";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/p/$projectId/lore/$entryId")({
  staticData: { sitemap: false },
  validateSearch: parseSparkActivity,
  loaderDeps: ({ search }) => ({ spark: search.spark, sparkJob: search.sparkJob }),
  loader: async ({ context, params, deps }) => {
    void context.queryClient.prefetchQuery(loreIndexQuery(params.projectId));
    const entry = await context.queryClient.ensureQueryData(entryQuery(params.entryId));
    if (entry.type === "species" && entry.project_id === params.projectId) {
      throw redirect({ to: "/p/$projectId/species", params: { projectId: params.projectId }, search: { entry: entry.id, spark: deps.spark, sparkJob: deps.sparkJob }, replace: true });
    }
  },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  head: () => ({ meta: [{ title: "Lore entry — Forge & Ink" }, { name: "description", content: "A type-specific dossier for one piece of your world's lore: its facts, tags, artwork and every place it appears." }, { property: "og:title", content: "Lore entry — Forge & Ink" }, { property: "og:description", content: "One dossier per person, creature, place, relic or event — facts, tags, artwork and connections." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: EntryPage,
});

type Draft = Pick<LoreEntry, "name" | "type" | "summary" | "tags" | "is_favorite" | "start_year" | "end_year" | "realm_id"> & { properties: Property[]; body: JSONContent | null };

function EntryPage() {
  const { projectId, entryId } = Route.useParams();
  const { data: entry } = useSuspenseQuery(entryQuery(entryId));
  const { spark, sparkJob } = Route.useSearch();
  return <EntryEditor key={entry.id} projectId={projectId} entry={entry} activity={spark} activityJob={sparkJob} />;
}

function yearsLabel(from: number | null, to: number | null,cal?:YearFormat|null): string | null {
  if (from === null && to === null) return null;
  if (from === null) return `until ${formatYear(to!,cal)}`;
  return formatSpan(from,to,cal);
}

export function EntryEditor({ projectId, entry, activity, activityJob }: { projectId: string; entry: LoreEntry; activity?: SparkActivityTool; activityJob?: string }) {
  const navigate = useNavigate();
  const openedType = useRef(entry.type);
  const qc = useQueryClient();
  const invalidate = useInvalidateLore(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const {data:dateRealms=[],isLoading:dateRealmsLoading,isError:dateRealmsError}=useRealms(projectId);
  const dateContext=useQuery({queryKey:["lore-date-context",projectId],queryFn:async()=>{
    const [c,a]=await Promise.all([supabase.from("calendars").select("*").eq("project_id",projectId).order("created_at"),supabase.from("chronology_anchors").select("*").eq("project_id",projectId)]);
    if(c.error)throw c.error;if(a.error)throw a.error;return {calendars:c.data,anchors:a.data};
  }});
  const {data:linkedEdges=[],isPending:linkedPending,isError:linkedError}=useRelationships(projectId);
  const { data: role } = useMyRole(projectId);
  const { owner: queueOwner } = useReviewQueue();
  const canEdit = role === "owner" || role === "editor";
  const [mode, setMode] = useState<"edit" | "read">("edit");
  const reading = !canEdit || mode === "read";
  const [secret, setSecret] = useState(entry.is_secret);
  const [coverPath, setCoverPath] = useState(entry.cover_path);
  async function toggleSecret() {
    const next = !secret; setSecret(next);
    const { error } = await supabase.from("lore_entries").update({ is_secret: next }).eq("id", entry.id);
    if (error) { setSecret(!next); return toast.error(error.message); }
    invalidate(); toast.success(next ? "Hidden from viewers" : "Visible to viewers");
  }
  const [draft, setDraft] = useState<Draft>(() => ({
    name: entry.name, type: entry.type, summary: entry.summary, tags: entry.tags, is_favorite: entry.is_favorite,
    start_year: entry.start_year, end_year: entry.end_year, realm_id: entry.realm_id,
    properties: Array.isArray(entry.properties) ? (entry.properties as unknown as Property[]) : [],
    body: (entry.body as JSONContent) ?? null,
  }));
  const [status, setStatus] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const deleteAction = loreDeleteAction(entry);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deleteInFlight = useRef(false);
  const [outfitRequest, setOutfitRequest] = useState(0);
  const [workspacePage, setWorkspacePage] = useState<LoreWorkspacePageId>("overview");
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  function chooseWorkspacePage(page: LoreWorkspacePageId) {
    setWorkspacePage(page);
    requestAnimationFrame(() => {
      workspaceHeading.current?.focus({ preventScroll: true });
      workspaceHeading.current?.scrollIntoView?.({ block: "start" });
    });
  }
  const openEntrySection = useCallback((id: string, nested?: string) => {
    const page = lorePageForSection(id);
    if (page) setWorkspacePage(page);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const section = revealEntrySection(id);
      const target = nested ? revealEntrySection(nested) : section;
      (target ?? section)?.scrollIntoView?.({ block: "start" });
    }));
  }, []);
  useEffect(() => {
    const revealHash = () => {
      const id = window.location.hash.slice(1);
      if (id) openEntrySection(id);
    };
    revealHash();
    window.addEventListener("hashchange", revealHash);
    return () => window.removeEventListener("hashchange", revealHash);
  }, [entry.id, canEdit, openEntrySection]);
  const [relationshipLaunch,setRelationshipLaunch]=useState<{choiceKey:string;sequence:number;targetTypes?:readonly string[]}>();
  const [galleryOpen,setGalleryOpen]=useState(false);
  const [sparkLaunch,setSparkLaunch]=useState({artwork:0,figure:0,banner:0,token:0});
  const [artworkLaunchJob, setArtworkLaunchJob] = useState<string>();
  const [historyInterview,setHistoryInterview]=useState<{year:number;sequence:number}>();
  const [historyPortrait,setHistoryPortrait]=useState<{stageId:string;sequence:number}>();
  const [reviewLaunch, setReviewLaunch] = useState(0);
  const [speciesReviewRequest,setSpeciesReviewRequest]=useState<{sequence:number;area:ReviewArea;scope:"facts"|"revise"}>();
  const [characterSparkOpen, setCharacterSparkOpen] = useState(false);
  const [characterDraftId, setCharacterDraftId] = useState<string>();
  const [sheetLaunch, setSheetLaunch] = useState<ReferenceSheetLaunch>();
  const [speciesTool,setSpeciesTool]=useState<{section:"references"|"science";sequence:number}>();
  useEffect(() => {
    if (!canEdit || !activity) return;
    setMode("edit");
    if (activity === "review") setReviewLaunch((sequence) => sequence + 1);
    else if (activity === "character-draft") {
      setCharacterDraftId(activityJob);
      setCharacterSparkOpen(true);
    } else if (activity === "reference-sheet") {
      openEntrySection(entry.type === "species" ? "species-editor" : "identity");
      const launch: ReferenceSheetLaunch = {
        jobId: activityJob,
        consume: () => setSheetLaunch((current) => current === launch ? undefined : current),
      };
      setSheetLaunch(launch);
      if (entry.type === "species") setSpeciesTool((current) => ({ section: "references", sequence: (current?.sequence ?? 0) + 1 }));
    } else {
      openEntrySection(activity === "artwork" ? "cover-artwork" : "map-token");
      if (activity === "artwork") setArtworkLaunchJob(activityJob);
      setSparkLaunch((launch) => ({ ...launch, [activity]: launch[activity] + 1 }));
    }
    if (entry.type === "species") {
      void navigate({ to: "/p/$projectId/species", params: { projectId }, search: { entry: entry.id }, replace: true });
    } else {
      void navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: entry.id }, search: {}, replace: true });
    }
  }, [activity, activityJob, canEdit, entry.id, entry.type, navigate, openEntrySection, projectId]);
  const [speciesExceptions,setSpeciesExceptions]=useState(false);
  const snapshotDone = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(draft); latest.current = draft;
  const savedDraft = useRef(draft);

  function update(patch: Partial<Draft>) { setDraft((d) => ({ ...d, ...patch })); setStatus("dirty"); clearTimeout(timer.current); timer.current = setTimeout(save, 800); }

  async function save(throwOnError = false, approvedDraft?: { value: Draft; updatedAt: string; unchangedBody?: Pick<LoreEntry, "body_text" | "mentions"> }) {
    if (deleteInFlight.current) { if (throwOnError) throw new Error("This entry is being deleted."); return; }
    const d = approvedDraft?.value ?? latest.current;
    if (d === savedDraft.current) return;
    if (!d.name.trim()) { setStatus("error"); if (throwOnError) throw new Error("Give this entry a name first."); return; }
    setStatus("saving");
    try {
      if (!snapshotDone.current) {
        snapshotDone.current = true;
        await supabase.from("revisions").insert({ project_id: projectId, lore_entry_id: entry.id, snapshot: { name: entry.name, type: entry.type, summary: entry.summary, body: entry.body, properties: entry.properties, tags: entry.tags, start_year:entry.start_year,end_year:entry.end_year,realm_id:entry.realm_id } as never });
      }
      const bodyIndex = approvedDraft?.unchangedBody ?? { body_text: extractText(d.body), mentions: extractMentions(d.body) };
      const write = supabase.from("lore_entries").update({
        name: d.name.trim(), type: d.type, summary: d.summary, tags: d.tags, is_favorite: d.is_favorite,
        start_year: d.start_year, end_year: d.end_year, realm_id:d.realm_id, properties: d.properties as never, body: d.body as never,
        ...bodyIndex,
      }).eq("id", entry.id);
      if (approvedDraft) {
        const { data, error } = await write.eq("updated_at", approvedDraft.updatedAt).select("id").maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("This character changed while the draft was open. Reopen the entry and generate fresh suggestions.");
        latest.current = d;
        setDraft(d);
      } else {
        const { error } = await write;
        if (error) throw error;
      }
      savedDraft.current = d;
      qc.setQueryData<LoreEntry>(qk.entry(entry.id), (old) => old ? { ...old, ...d, properties: d.properties as never, body: d.body as never, ...bodyIndex } : old);
      setStatus(latest.current === d ? "saved" : "dirty");
      invalidate(); qc.invalidateQueries({ queryKey: qk.revisions(entry.id) });
      if (latest.current === d && openedType.current !== d.type) {
        if (d.type === "species") void navigate({ to: "/p/$projectId/species", params: { projectId }, search: { entry: entry.id }, replace: true });
        else if (openedType.current === "species") void navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: entry.id }, replace: true });
      }
    } catch (e) { setStatus("error"); toast.error((e as Error).message); if (throwOnError) throw e; }
  }
  /** Spark reads the saved entry, so pending edits are written first. */
  async function flush() { clearTimeout(timer.current); await save(true); }
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void save(); } }, []); // flush on leave
  useEffect(()=>{if(status==="saved")return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[status]);

  async function remove() {
    if (!canEdit || entry.project_id !== projectId || status === "saving" || deleteInFlight.current) return;
    deleteInFlight.current = true;
    setDeleting(true);
    clearTimeout(timer.current);
    timer.current = undefined;
    try {
      const { data, error } = await supabase.from("lore_entries").delete().eq("id", entry.id).eq("project_id", projectId).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("The entry could not be deleted. Check your permissions or refresh the library.");
    } catch (error) {
      deleteInFlight.current = false;
      setDeleting(false);
      if (latest.current !== savedDraft.current) setStatus("error");
      toast.error(error instanceof Error ? error.message : String((error as {message?: string})?.message ?? "Could not delete entry."));
      return;
    }
    setDeleteOpen(false);
    setStatus("saved");
    qc.setQueryData<LoreEntry[]>(qk.lore(projectId), old => old?.filter(item => item.id !== entry.id));
    invalidate();
    void qc.invalidateQueries({ queryKey: ["features"] });
    void qc.invalidateQueries({ queryKey: ["backlinks"] });
    toast.success("Entry deleted");
    if (entry.type === "species") await navigate({ to: "/p/$projectId/species", params: { projectId }, search: {}, replace: true });
    else await navigate({ to: "/p/$projectId/lore", params: { projectId }, search: { collection: deleteAction.collection }, replace: true });
    qc.removeQueries({ queryKey: qk.entry(entry.id), exact: true });
  }

  async function commitBanner(properties: Property[]) {
    clearTimeout(timer.current);
    const next = { ...latest.current, properties };
    latest.current = next; setDraft(next); setStatus("saving");
    const { error } = await supabase.from("lore_entries").update({
      name: next.name.trim(), type: next.type, summary: next.summary, tags: next.tags, is_favorite: next.is_favorite,
      start_year: next.start_year, end_year: next.end_year, realm_id:next.realm_id, properties: properties as never, body: next.body as never,
      body_text: extractText(next.body), mentions: extractMentions(next.body),
    }).eq("id", entry.id).eq("project_id", projectId).select("id").single();
    if (error) { setStatus("error"); throw error; }
    savedDraft.current = next;
    setStatus(latest.current === next ? "saved" : "dirty"); invalidate();
    await qc.invalidateQueries({ queryKey: qk.entry(entry.id) });
    await qc.invalidateQueries({ queryKey: galleryKey(entry.id) });
  }

  async function commitToken(properties: Property[]) {
    if (reading) throw new Error("Only world editors can assign tokens.");
    await flush();
    const before = latest.current;
    const { data: current, error: readError } = await supabase.from("lore_entries").select("properties,updated_at")
      .eq("id", entry.id).eq("project_id", projectId).single();
    if (readError || !current) throw new Error("The lore entry could not be read. Try again.");
    const currentProperties = Array.isArray(current.properties) ? current.properties as unknown as Property[] : [];
    const merged = tokenProperties(currentProperties, tokenPath(properties), tokenStyle(properties));
    const { error } = await supabase.from("lore_entries").update({ properties: merged as never })
      .eq("id", entry.id).eq("project_id", projectId).eq("updated_at", current.updated_at).select("id").single();
    if (error) throw new Error("The token could not be assigned. Refresh the entry and try again.");
    const updated = { ...before, properties: merged };
    savedDraft.current = updated;
    if (latest.current === before) {
      latest.current = updated;
      setDraft(updated);
    } else {
      const draft = latest.current;
      const next = { ...draft, properties: tokenProperties(draft.properties, tokenPath(merged), tokenStyle(merged)) };
      latest.current = next;
      setDraft(next);
    }
    qc.setQueryData<LoreEntry>(qk.entry(entry.id), (old) => old ? { ...old, properties: merged as never } : old);
    invalidate();
    void qc.invalidateQueries({ queryKey: qk.entry(entry.id) });
  }

  async function galleryCover(path: string) {
    await flush();
    const { error } = await supabase.from("lore_entries").update({ cover_path: path }).eq("id", entry.id).eq("project_id", projectId).select("id").single();
    if (error) throw error;
    setCoverPath(path);
    await qc.invalidateQueries({ queryKey: qk.entry(entry.id) }); invalidate();
  }

  async function removeGalleryImages(paths:string[]) {
    if (reading || !paths.length) throw new Error("Editing is unavailable.");
    await flush();
    const next=detachGalleryPaths(coverPath,latest.current.properties,paths);
    // Clear entry links before removing gallery rows, otherwise the artwork trigger can recreate them.
    const changed=next.cover!==coverPath||next.properties.length!==latest.current.properties.length;
    if(changed){
      const {error}=await supabase.from("lore_entries").update({cover_path:next.cover,properties:next.properties as never}).eq("id",entry.id).eq("project_id",projectId).select("id").single();
      if(error)throw error;
      const d={...latest.current,properties:next.properties};
      latest.current=d;setDraft(d);savedDraft.current=d;setCoverPath(next.cover);setStatus("saved");
      qc.setQueryData<LoreEntry>(qk.entry(entry.id),old=>old?{...old,cover_path:next.cover,properties:next.properties as never}:old);
      invalidate();
    }
    // Batch small requests to avoid excessive URL length; never remove shared storage bytes.
    try{
      for(let i=0;i<paths.length;i+=20){
        const {error}=await supabase.from("lore_gallery_images").delete().eq("project_id",projectId).eq("lore_entry_id",entry.id).in("storage_path",paths.slice(i,i+20));
        if(error)throw error;
      }
    }finally{await qc.invalidateQueries({queryKey:galleryKey(entry.id)});await qc.invalidateQueries({queryKey:qk.entry(entry.id)});}
  }

  const T = typeDef(draft.type);
  const linkedSpecies = ["character","ruler"].includes(draft.type) ? lore.find(e=>e.id===selectedSpeciesId(draft.properties)&&e.type==="species"&&e.project_id===projectId) : undefined;
  const speciesVisible=(key:string)=>speciesExceptions||draft.properties.some(p=>p.key.toLowerCase()===key.toLowerCase()&&p.value.trim())||!speciesTraitHidden(key,linkedSpecies?.properties,draft.properties);
  const speciesOptions=(key:string)=>speciesExceptions?undefined:allowedSpeciesOptions(key,linkedSpecies?.properties,draft.properties);
  const speciesSingle=(key:string)=>speciesChoiceIsSingle(key,linkedSpecies?.properties,draft.properties);
  const inheritedTraits=inheritedSpeciesFacts(draft.properties,linkedSpecies);
  const shape: EntryShape = withSpeciesDefaults({ name: draft.name, type: draft.type, summary: draft.summary, properties: draft.properties },linkedSpecies);
  const identityKeys = ["character","ruler"].includes(draft.type) ? ["Species",...CHARACTER_FIELDS.map(f=>f.key)] : draft.type==="species" ? SPECIES_QUESTION_KEYS : [];
  const humanoid = isHumanoid(shape);
  const characterWorkspace=["character","ruler"].includes(draft.type);
  const wardrobeAvailable=humanoid&&CULTURE_TYPES.includes(draft.type);
  function requestOutfit(){openEntrySection("figure-wardrobe");setOutfitRequest(n=>n+1);}
  const sections = cultureSectionIds(shape);
  const traitGroups = traitGroupsFor(shape);
  const attributeVisible = (key:string) => speciesVisible(key) && !speciesQuestionOwnsField(draft.type,key);
  const editableTraitGroups = traitGroups.filter(g=>attributeVisible(g.key));
  const editableCultureSections = sections.filter(id=>CULTURE_SECTIONS.some(s=>s.id===id&&s.fields.some(f=>attributeVisible(f.key))));
  const characterCulture = splitCharacterCultureSections(editableCultureSections);
  const overviewCulture = characterWorkspace ? characterCulture.society : editableCultureSections;
  const { data: savedTemplate = [] } = useTemplate(projectId, draft.type);
  async function applyCharacterDraft(mode: "fill" | "revise", suggestions: CharacterSuggestion[], updatedAt: string) {
    if (!canEdit || reading) throw new Error("Editing is unavailable.");
    const { data: row, error } = await supabase.from("lore_entries")
      .select("name,type,summary,tags,is_favorite,start_year,end_year,realm_id,properties,body,body_text,mentions")
      .eq("project_id", projectId).eq("id", entry.id).eq("updated_at", updatedAt).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("This character changed while the draft was open. Generate fresh suggestions.");
    const current = { ...row, body: row.body as JSONContent | null, properties: loreProperties(row.properties) };
    const currentSpecies = lore.find((item) => item.id === selectedSpeciesId(current.properties) && item.type === "species" && item.project_id === projectId);
    const next = { ...current, ...applyCharacterSuggestions(current, mode, suggestions, currentSpecies, savedTemplate) };
    const unchangedBody = next.body === current.body ? { body_text: row.body_text, mentions: row.mentions } : undefined;
    clearTimeout(timer.current);
    await save(true, { value: next, updatedAt, unchangedBody });
    toast.success("Character draft applied");
  }
  async function applyImpact(review:ImpactReview,selected:string[]){
    if(!canEdit||reading)throw new Error("Editing is unavailable.");
    if(latest.current!==savedDraft.current)throw new Error("Save pending changes and generate a fresh review.");
    const before=latest.current;
    const {data:rows,error:sourceError}=await supabase.from("lore_entries").select("id,type,is_secret,updated_at").eq("project_id",projectId).in("id",[review.eventId,...(review.targetId?[review.targetId]:[])]);
    if(sourceError||!rows?.some(e=>e.id===review.eventId&&e.type==="event"&&!e.is_secret&&e.updated_at===review.eventUpdatedAt)||(review.targetId&&!rows?.some(e=>e.id===review.targetId&&!e.is_secret&&e.updated_at===review.targetUpdatedAt)))throw new Error("The event or relationship target changed. Generate a fresh review.");
    const {data:row,error}=await supabase.from("lore_entries").select("name,type,summary,tags,is_favorite,start_year,end_year,realm_id,properties,body,body_text,mentions").eq("project_id",projectId).eq("id",entry.id).eq("updated_at",review.subjectUpdatedAt).maybeSingle();
    if(error||!row||latest.current!==before)throw new Error("The character changed. Generate a fresh review.");
    const next={...row,body:row.body as JSONContent|null,properties:applyEventImpact(loreProperties(row.properties),review,selected,()=>crypto.randomUUID())};
    clearTimeout(timer.current);
    await save(true,{value:next,updatedAt:review.subjectUpdatedAt,unchangedBody:{body_text:row.body_text,mentions:row.mentions}});
    toast.success("Selected event consequences saved");
  }
  const templateKeys = templateFields(draft.type, savedTemplate);
  const linkedKeys=linkedFieldDefinitions(draft.type).map(f=>f.key);
  const linkedFacts=resolveLinkedFacts(draft.type,entry.id,projectId,draft.properties,lore,linkedEdges,canEdit);
  const hasLinkedFacts=linkedFacts.length>0&&(!reading||linkedPending||linkedError||linkedFacts.some(f=>f.note.trim()||f.links.length));
  const linkedShape={...shape,properties:linkedDossierProperties(loreProperties(shape.properties),linkedFacts)};
  function openLinkedRelationship(choiceKey:string,targetTypes?:readonly string[]){
    if(reading||!canEdit)return;
    setRelationshipLaunch(old=>({choiceKey,targetTypes,sequence:(old?.sequence??0)+1}));
    openEntrySection("connections");
  }
  const editorOwnedKeys = [...specialistEditorKeys(draft.type, identityKeys, traitGroups, sections, speciesVisible),...linkedKeys];
  const genericTemplateKeys = genericEditorFields(templateKeys, editorOwnedKeys).filter(speciesVisible);
  const blueprintKeys = [...templateKeys, ...traitGroups.map((g) => g.key), ...(hasBodyForm(draft.type) ? [BODY_FORM_KEY] : []), ...(draft.type === "biome" ? Object.values(BIOME_KEYS) as string[] : [])];
  const isOwnField = (k: string) => !linkedKeys.includes(k) && (reading || !editorOwnedKeys.includes(k)) && !isDeepProperty(k) && !isBannerProperty(k) && !isTokenProperty(k) && !isClothingProperty(k) && !(CULTURE_TYPES.includes(draft.type) && isCultureProperty(k)) && !k.startsWith("_") && k !== "Exports" && !blueprintKeys.includes(k);
  const looseKeys = [...new Set(draft.properties.map((p) => p.key).filter((k) => k && isOwnField(k)))];
  const repeatedFields=repeatedLoreFields(draft.properties),cleanedFields=removeIdenticalLoreFields(draft.properties),redundantFields=draft.properties.length-cleanedFields.length;
  const years = yearsLabel(draft.start_year, draft.end_year,calendarForRealm(dateContext.data?.calendars??[],draft.realm_id));
  const hasBody = extractText(draft.body).trim().length > 0;
  const hasDetails = reading
    ? (Array.isArray(shape.properties) ? shape.properties as Property[] : draft.properties).some(p => p.value?.trim() && p.key !== FIGURE_KEY && !isBannerProperty(p.key) && !isTokenProperty(p.key) && !isClothingProperty(p.key) && !p.key.startsWith("_"))
    : genericTemplateKeys.length > 0;
  const hasAttributes = !reading && Boolean((!characterWorkspace && editableTraitGroups.length) || overviewCulture.length || draft.type === "biome");
  const hasPhysicalAttributes = !reading && characterWorkspace && Boolean(editableTraitGroups.length || characterCulture.biology.length);
  const hasDeepDive = reading
    ? resolvedDeepProperties({ id: entry.id, type: draft.type, name: draft.name, properties: draft.properties }, lore).length > 0
    : packsFor(draft.type).length > 0;
  function openSparkTool(tool:SparkEntryTool){
    if(tool.speciesSection){const section=tool.speciesSection;setSpeciesTool(old=>({section,sequence:(old?.sequence??0)+1}));}
    if(tool.launch==="outfit"){requestOutfit();return;}
    if(tool.launch){const launch=tool.launch;if(launch==="artwork")setArtworkLaunchJob(undefined);setSparkLaunch(old=>({...old,[launch]:old[launch]+1}));}
    openEntrySection(tool.section, tool.nested);
  }
  const preparation=readPreparation(draft.properties);
  const hasMusic=!!(loreFact(draft.properties,MUSIC_KEY)||loreFact(draft.properties,SONG_PLAN_KEY));
  const hasSound=!!loreFact(draft.properties,SOUND_KEY);
  const studioActions=entryStudioActions(draft.type,draft.properties);
  function openStudio(action:EntryStudioAction){if(entry.project_id!==projectId)return;void (canEdit?flush():Promise.resolve()).then(()=>navigate({to:"/p/$projectId/lore",params:{projectId},search:{studio:action.studio,subject:entry.id,audioTool:action.audioTool}})).catch(()=>{});}
  const resourceEditor = !reading && ((T.geographic && !["landmark", "world", "continent"].includes(draft.type)) || ["faction", "civilisation"].includes(draft.type));
  const readerArtwork = reading && ((humanoid && draft.properties.some(p => p.key === FIGURE_KEY && p.value)) || bannerPath(draft.properties) || tokenPath(draft.properties));
  const workspaceSectionIds = [
    "entry-basics", "story", "entry-tags", "connections", "appears", "gallery",
    ...(!reading ? ["entry-organisation", "own-fields", "revisions", "active-period", "generation-intelligence", "map-token"] : []),
    ...(!reading || coverPath ? ["cover-artwork"] : []),
    ...(hasDetails ? ["details"] : []),
    ...(hasAttributes ? ["attributes"] : []),
    ...(hasPhysicalAttributes ? ["physical-attributes"] : []),
    ...(hasLinkedFacts ? ["linked-lore"] : []),
    ...(hasDeepDive ? ["deep-dive"] : []),
    ...(!reading && hasBodyForm(draft.type) ? ["body-form"] : []),
    ...(characterWorkspace ? ["species-lineage", "appearance-notes", "anatomical-markings", "family-lineage", "character-voice", "character-personality", "character-memories", "character-knowledge", "character-evolution", "visual-dna", "identity"] : []),
    ...(characterWorkspace && canEdit ? ["character-conversation", "character-life-timeline"] : []),
    ...(characterWorkspace && !reading && canEdit ? ["event-impact"] : []),
    ...(wardrobeAvailable ? ["smart-wardrobe", ...(!reading ? ["figure-wardrobe", ...(characterWorkspace ? ["wardrobe-design"] : [])] : [])] : []),
    ...(draft.type === "species" ? ["species-editor", "species-inheritance"] : []),
    ...(["story", "event"].includes(draft.type) ? ["scene-studio"] : []),
    ...(draft.type === "language" ? ["language-forge"] : []),
    ...(draft.type === "flora" ? ["herbalist"] : []),
    ...(["religion", "deity"].includes(draft.type) ? ["faith-forge"] : []),
    ...(["species", "fauna", "flora", "biome", "region"].includes(draft.type) ? ["ecology-forge"] : []),
    ...(["species", "fauna"].includes(draft.type) ? ["specimen-catalogue"] : []),
    ...(draft.type === "fauna" ? ["creature-materials"] : []),
    ...(["artefact", "instrument", "settlement", "landmark", "civilisation", "faction"].includes(draft.type) ? ["artisan-forge"] : []),
    ...(draft.type === "artefact" && preparation && !wardrobeAssetKind(draft.properties) ? ["alchemist"] : []),
    ...(draft.type === "artefact" && wardrobeAssetKind(draft.properties) ? ["wardrobe-asset"] : []),
    ...(["civilisation", "kingdom", "religion", "species", "biome"].includes(draft.type) ? ["cultural-dossier"] : []),
    ...((commerceTypes as readonly string[]).includes(draft.type) ? ["commerce-forge"] : []),
    ...(T.geographic ? ["atlas-facts"] : []),
    ...(resourceEditor ? ["resources"] : []),
    ...(hasMusic ? ["music-forge"] : []),
    ...(hasSound ? ["sound-forge"] : []),
    ...(readerArtwork ? ["reader-artwork"] : []),
    ...(!reading && BANNER_GROUPS.includes(draft.type) ? ["heraldry"] : []),
  ];
  const workspacePages = loreWorkspacePages(workspaceSectionIds);
  const currentPage = resolveLoreWorkspacePage(workspacePage, workspacePages);
  const sectionHidden = (id: string) => lorePageForSection(id) !== currentPage.id;


  return (
    <div className={cn("workspace-page lore-editor-page", role === "viewer" && "viewer-mode")} onClick={event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null;
      // A repeated anchor does not fire hashchange. Always reveal its page first.
      if (href?.startsWith("#") && lorePageForSection(href.slice(1))) openEntrySection(href.slice(1));
    }}>
      <WorkspaceEditorHeader breadcrumbs={<EntryBreadcrumbs projectId={projectId} entryId={entry.id} type={draft.type} name={draft.name} />} actions={<>
          {canEdit && <SaveStatus status={status} />}
          {canEdit&&status!=="saved"&&<Button variant="outline" size="sm" disabled={status==="saving"} onClick={()=>{void flush().catch(()=>{});}}>{status==="error"?"Retry save":status==="saving"?"Saving…":"Save now"}</Button>}
          {canEdit && <Button variant="outline" size="sm" aria-pressed={reading} onClick={() => {if(reading)setMode("edit");else void flush().then(()=>setMode("read")).catch(()=>{});}}>
            {reading ? <><PencilLine />Edit</> : <><BookOpenText />Read</>}</Button>}
          {canEdit && entry.project_id === projectId && <AlertDialog open={deleteOpen} onOpenChange={open => { if (!deleteInFlight.current) setDeleteOpen(open); }}>
            <AlertDialogTrigger asChild><Button type="button" variant="outline" size="sm" className="min-h-11 text-destructive hover:text-destructive" disabled={status === "saving" || deleting}><Trash2 />{deleteAction.label}</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle>{deleteAction.label}: “{draft.name}”?</AlertDialogTitle><AlertDialogDescription>This permanently deletes the full lore record, not just the current tab or studio. Its relationships are removed and map markers become unlinked notes. Any unsaved changes to this entry will be discarded. This can't be undone.</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={deleting || status === "saving"} onClick={event => { event.preventDefault(); void remove(); }}>{deleting ? "Deleting…" : "Permanently delete"}</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>}
      </>} />
      <div className="mt-5 flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow inline-flex items-center gap-1.5"><LoreEntryIcon type={draft.type} properties={draft.properties} className="size-5"/>{T.label}{secret && canEdit ? " · Secret" : ""}</p>
          <h1 className="mt-1 break-words font-display text-2xl sm:text-3xl">{draft.name || "Untitled entry"}</h1>
        </div>
        {entry.project_id===projectId&&<div aria-label="Continue in another studio"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm" disabled={status==="saving"}>Open in studio ▾</Button></DropdownMenuTrigger><DropdownMenuContent align="end">{studioActions.map(action=><DropdownMenuItem key={action.id} onSelect={()=>openStudio(action)}>{action.label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div>}
      </div>
      {!reading && <details id="entry-spark-assistance" className="mt-3 rounded-lg border bg-card/50">
        <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-medium">Spark assistance <span className="font-normal text-muted-foreground">· review, artwork &amp; more</span></summary>
        <div className="px-3 pb-3">
      {!reading&&<SparkEntryToolkit capabilities={{type:draft.type,artworkLabel:artworkSpec(shape).label,portrait:artworkSpec(shape).kind==="portrait"&&!artworkSpec(shape).transparent,individual:characterWorkspace,wardrobe:wardrobeAvailable,culture:sections.length>0,heraldry:BANNER_GROUPS.includes(draft.type),hasFigure:draft.properties.some(p=>p.key===FIGURE_KEY&&!!p.value),secret,hasToken:!!tokenPath(draft.properties)}} character={characterWorkspace && <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => { setCharacterDraftId(undefined); setCharacterSparkOpen(true); }}>Character Spark</Button>} review={<LoreReviewPanel speciesReviewRequest={speciesReviewRequest} launchRequest={reviewLaunch} projectId={projectId} entryId={entry.id} realmId={draft.realm_id} subject={draft} lore={lore} beforeReview={flush} onApply={async (patch,checked) => { clearTimeout(timer.current); const before=latest.current; const next={...before,...patch}; if(checked){if(await reviewSnapshot(before)!==checked.snapshot||latest.current!==before)throw Error("This entry changed while reviewing. Reopen the review."); if(Object.keys(patch).length){const revision=await supabase.from("revisions").insert({project_id:projectId,lore_entry_id:entry.id,snapshot:{name:before.name,type:before.type,summary:before.summary,body:before.body,properties:before.properties,tags:before.tags,start_year:before.start_year,end_year:before.end_year,realm_id:before.realm_id} as never});if(revision.error)throw revision.error;if(latest.current!==before)throw Error("This entry changed while preparing the revision.");await save(true,{value:next,updatedAt:checked.updatedAt});} }else{latest.current=next;setDraft(next);await save(true);} }} />} onOpen={openSparkTool}/>}
        </div>
      </details>}

      <LoreWorkspaceNav pages={workspacePages} value={currentPage.id} onChange={chooseWorkspacePage} headingRef={workspaceHeading} disabled={deleting}/>

      {characterSparkOpen && characterWorkspace && !reading && <CharacterDraftDialog key={characterDraftId ?? "new"} projectId={projectId} jobId={characterDraftId}
        existing={{ id: entry.id, coverPath, beforeDraft: flush, apply: applyCharacterDraft }}
        onClose={() => setCharacterSparkOpen(false)} />}
      <div id="lore-workspace-content" aria-labelledby="lore-workspace-heading" className="mt-4 grid min-w-0 grid-cols-1 gap-3">
        <div className="contents">

          <section id="entry-basics" hidden={sectionHidden("entry-basics")} aria-label="Entry basics" className={cn("min-w-0 rounded-lg border bg-card p-3 sm:p-5", sectionHidden("entry-basics") && "hidden")}>
            {reading ? <>
              <h3 className="font-display text-xl">About this {T.label.toLowerCase()}</h3>
              {draft.summary && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{draft.summary}</p>}
              <p className="mt-3 text-xs text-muted-foreground">{CANON_LABELS[canonState(draft.properties)]}</p>
              <DossierVitals entry={linkedShape} label={T.label} years={years}/>
            </> : <div className="space-y-4">
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(160px,220px)_minmax(0,1fr)]">
                <div><p className="mb-1.5 text-sm font-medium">Entry type</p><TypeSelect value={draft.type} onChange={type=>update({type})} className="min-h-11 w-full justify-between"/></div>
                <label className="block text-sm font-medium">Name<Input value={draft.name} onChange={event=>update({name:event.target.value})} aria-label="Name" className="mt-1.5 min-h-11"/></label>
              </div>
              <label className="block text-sm font-medium">Summary <span className="font-normal text-muted-foreground">· optional</span><Textarea value={draft.summary ?? ""} onChange={event=>update({summary:event.target.value || null})} aria-label="Summary" placeholder="What should someone know about this entry first?" rows={3} className="mt-1.5 resize-y"/></label>
              <p className="text-xs text-muted-foreground">Changes save automatically. Add as much or as little detail as you need, and move between pages at any time.</p>
            </div>}
          </section>

          <EntrySection id="story" hidden={sectionHidden("story")} title={characterWorkspace?"Biography":reading ? "Story" : "Writing"}>
            {reading ? (hasBody ? <LoreEditor key="reader" readOnly projectId={projectId} content={draft.body} onChange={() => {}} entries={lore.filter((e) => e.id !== entry.id)}
              onOpenMention={(id) => navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: id } })} />
              : <p className="text-sm text-muted-foreground">Nothing has been written about {draft.name || "this entry"} yet.</p>)
              : <LoreEditor key="editor" projectId={projectId} content={draft.body} onChange={(body) => update({ body })} entries={lore.filter((e) => e.id !== entry.id)}
                onOpenMention={(id) => navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: id } })} />}
          </EntrySection>
          {!reading && <EntrySection id="entry-organisation" hidden={sectionHidden("entry-organisation")} title="Organisation & visibility">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="Favourite" aria-pressed={draft.is_favorite} onClick={()=>update({is_favorite:!draft.is_favorite})} className="inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent"><Star className={cn("size-4",draft.is_favorite&&"fill-primary text-primary")}/>Favourite</button>
              <button type="button" aria-label={secret ? "Secret entry — hidden from viewers" : "Mark secret (hide from viewers)"} aria-pressed={secret} onClick={toggleSecret} className={cn("inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent",secret&&"border-primary text-primary")}><EyeOff className="size-4"/>{secret?"Secret":"Hide from viewers"}</button>
            </div>
            <label className="mt-4 block text-sm font-medium">Canon status<select aria-label="Canon status" className="mt-1.5 block min-h-11 w-full rounded-md border bg-background px-3" value={canonState(draft.properties)} onChange={event=>{const next=event.target.value as CanonState;if(CANON_STATES.includes(next))update({properties:setCanonState(latest.current.properties,next)});}}>{CANON_STATES.map(state=><option key={state} value={state}>{CANON_LABELS[state]}</option>)}</select></label>
            <p className="mt-2 text-xs text-muted-foreground">Non-canon entries are excluded from Writing Studio’s structured lore context. Use “Hide from viewers” to control visibility.</p>
          </EntrySection>}
          {(!reading || coverPath) && <EntrySection id="cover-artwork" hidden={sectionHidden("cover-artwork")} title={characterWorkspace?"Portrait & artwork creator":"Cover artwork"}>
            <Cover projectId={projectId} entryId={entry.id} path={coverPath} onPath={setCoverPath} readOnly={reading}
              artwork={!reading ? <ArtworkCreator launchRequest={sparkLaunch.artwork} historicalLaunch={historyPortrait} launchJobId={artworkLaunchJob} queueOwner={queueOwner} projectId={projectId} entryId={entry.id} entry={shape} onBeforeGenerate={flush} onSaved={setCoverPath} /> : null} />
          </EntrySection>}
          {reading ? (hasDetails && <EntrySection id="details" hidden={sectionHidden("details")} title="Details"><ReaderFacts entry={shape} properties={Array.isArray(shape.properties)?shape.properties as Property[]:draft.properties} templateKeys={templateKeys.filter(k=>!linkedKeys.includes(k))} looseKeys={looseKeys} /></EntrySection>) : <>
            {hasDetails && <EntrySection id="details" hidden={sectionHidden("details")} title="Details"><TypeBlueprint visible={speciesVisible} allowedOptions={speciesOptions} projectId={projectId} type={draft.type} properties={draft.properties} onChange={(properties) => update({ properties })} extraKeys={[]} excludedKeys={editorOwnedKeys} inherited={inheritedTraits} /></EntrySection>}
            {hasPhysicalAttributes && <EntrySection id="physical-attributes" hidden={sectionHidden("physical-attributes")} title="Physical appearance & natural traits"><div className="space-y-4">
              <TraitChecklist visible={attributeVisible} allowedOptions={speciesOptions} singleChoice={speciesSingle} inherited={inheritedTraits} projectId={projectId} type={draft.type} groups={editableTraitGroups} title="Body & abilities" properties={draft.properties} onChange={(properties) => update({ properties })} />
              {characterCulture.biology.length > 0 && <CultureBlueprint onBeforeGenerate={flush} visible={attributeVisible} allowedOptions={speciesOptions} singleChoice={speciesSingle} inherited={inheritedTraits} entryId={entry.id} properties={draft.properties} onChange={(properties) => update({ properties })} onGenerateOutfit={requestOutfit} showWardrobe={false} sections={characterCulture.biology} humanoid={humanoid} title="Appearance & diet" />}
            </div></EntrySection>}
            {hasAttributes && <EntrySection id="attributes" hidden={sectionHidden("attributes")} title={characterWorkspace?"Society & culture":"Attributes"}><div className="space-y-4">
              {!characterWorkspace && <TraitChecklist visible={attributeVisible} allowedOptions={speciesOptions} singleChoice={speciesSingle} inherited={inheritedTraits} projectId={projectId} type={draft.type} groups={editableTraitGroups} title={draft.type === "species" && !humanoid ? "Creature at a glance" : hasBodyForm(draft.type) && !humanoid && draft.type !== "fauna" ? "Body & abilities" : undefined} properties={draft.properties} onChange={(properties) => update({ properties })} />}
              {overviewCulture.length > 0 && <CultureBlueprint onBeforeGenerate={flush} visible={attributeVisible} allowedOptions={speciesOptions} singleChoice={speciesSingle} inherited={inheritedTraits} entryId={entry.id} properties={draft.properties} onChange={(properties) => update({ properties })} onGenerateOutfit={requestOutfit} showWardrobe={!characterWorkspace}
                sections={overviewCulture} humanoid={humanoid} title={characterWorkspace?"Society & culture":humanoid?"Culture blueprint":"Society & culture"} />}
              {draft.type === "biome" && <BiomePicker entryId={entry.id} name={draft.name} summary={draft.summary} properties={draft.properties} onChange={(properties) => update({ properties })} onBeforeSpark={flush} />}
            </div></EntrySection>}
          </>}
          {characterWorkspace && <EntrySection id="species-lineage" hidden={sectionHidden("species-lineage")} loadOn="visible" title="Species and lineage"><SpeciesIdentityPanel exceptions={speciesExceptions} onExceptionsChange={setSpeciesExceptions} projectId={projectId} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} onChange={properties=>update({properties})} onCreated={invalidate} /></EntrySection>}
          {draft.type === "species" && <EntrySection id="species-editor" hidden={sectionHidden("species-editor")} title="Species editor"><SpeciesCreator populationArtwork={{projectId,entryId:entry.id,speciesName:draft.name,summary:draft.summary,coverPath,beforeGenerate:flush,onApprove:async(groupId,path,metadata)=>{
 if(!canEdit||reading)throw Error("Editing is unavailable.");
 await flush();const before=latest.current;
 const [saved,art]=await Promise.all([supabase.from("lore_entries").select("type,properties,updated_at").eq("project_id",projectId).eq("id",entry.id).single(),supabase.from("lore_gallery_images").select("storage_path,caption").eq("project_id",projectId).eq("lore_entry_id",entry.id).eq("storage_path",path).maybeSingle()]);
 if(saved.error||art.error||!saved.data||saved.data.type!=="species"||!art.data)throw Error("The selected population artwork is unavailable.");
 if(JSON.stringify(saved.data.properties)!==JSON.stringify(before.properties)||latest.current!==before)throw Error("The species changed. Reload before approving.");
 if(!populationGallery([{path:art.data.storage_path,label:art.data.caption}],before.properties,groupId).length)throw Error("Artwork belongs to a different population.");
 const properties=metadata?approvePopulationVisual(before.properties,path,groupId,metadata):setSpeciesVisuals(before.properties,readSpeciesVisuals(before.properties).filter(v=>v.path!==path||v.raceId!==groupId));
 clearTimeout(timer.current);await save(true,{value:{...before,properties},updatedAt:saved.data.updated_at});
}}} onReview={(area,scope)=>setSpeciesReviewRequest(previous=>({sequence:(previous?.sequence??0)+1,area,scope}))} toolRequest={speciesTool} properties={draft.properties} onChange={(properties) => update({ properties })} readOnly={reading||!canEdit} groupSpark={{projectId,entryId:entry.id,beforeReview:flush,onApply:async(properties,checked)=>{if(!canEdit)throw Error("Editing is unavailable.");const before=latest.current;if(await groupDraftBasis(before.properties)!==checked.basis||latest.current!==before)throw Error("The species changed. Generate fresh suggestions.");clearTimeout(timer.current);const revision=await supabase.from("revisions").insert({project_id:projectId,lore_entry_id:entry.id,snapshot:{name:before.name,type:before.type,summary:before.summary,body:before.body,properties:before.properties,tags:before.tags,start_year:before.start_year,end_year:before.end_year,realm_id:before.realm_id} as never});if(revision.error)throw revision.error;if(latest.current!==before)throw Error("The species changed while preparing the revision.");await save(true,{value:{...before,properties},updatedAt:checked.updatedAt});}}}
            references={<SpeciesVisualLibrary sheetLaunch={sheetLaunch} projectId={projectId} entryId={entry.id} name={draft.name} coverPath={coverPath} properties={draft.properties} readOnly={reading} onChange={properties=>update({properties})} onBeforeGenerate={flush} />}
            scientificView={<SpeciesScientificView projectId={projectId} entryId={entry.id} name={draft.name} coverPath={coverPath} properties={draft.properties} onBeforeGenerate={reading ? undefined : flush}
              onCalloutsChange={reading ? undefined : (path, labels) => update({ properties: setAnatomyCallouts(latest.current.properties, path, labels) })} />} /></EntrySection>}
          {!reading && hasBodyForm(draft.type) && <EntrySection id="body-form" hidden={sectionHidden("body-form")} title="Artwork body form">
            <BodyFormPicker entry={shape} properties={draft.properties} onChange={(properties) => update({ properties })} />
          </EntrySection>}
          {["story","event"].includes(draft.type)&&<EntrySection id="scene-studio" hidden={sectionHidden("scene-studio")} title="Scene studio"><SceneStudio key={entry.id} projectId={projectId} entryId={entry.id} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} onChange={properties=>update({properties})} onBeforeGenerate={flush}/></EntrySection>}
          {draft.type==="language"&&<EntrySection id="language-forge" hidden={sectionHidden("language-forge")} title="Language Forge"><LanguageForge projectId={projectId} entryId={entry.id} properties={draft.properties} readOnly={reading||!canEdit} onChange={properties=>update({properties})} beforeReview={flush}/></EntrySection>}
          {["civilisation","kingdom","religion","species","biome"].includes(draft.type)&&<EntrySection id="cultural-dossier" hidden={sectionHidden("cultural-dossier")} title="Connected cultural & natural world"><CulturalDossier projectId={projectId} entry={entry} entries={lore}/></EntrySection>}
          {draft.type==="flora"&&<EntrySection id="herbalist" hidden={sectionHidden("herbalist")} title="Herbalist · botanical field guide"><HerbalistFieldGuide projectId={projectId} entryId={entry.id} properties={draft.properties} entries={lore}/><Button type="button" variant="outline" size="sm" className="mt-3" disabled={status==="saving"} onClick={()=>openStudio({id:"herbalist",label:"Open in Herbalist",studio:"herbalist"})}>Open Herbalist properties & components</Button></EntrySection>}
          {draft.type==="artefact"&&preparation&&!wardrobeAssetKind(draft.properties)&&<EntrySection id="alchemist" hidden={sectionHidden("alchemist")} title="Fictional preparation"><p className="text-sm font-medium">{preparation.kind} · {preparationSelections(preparation).length} selected components</p>{preparation.effect&&<p className="mt-2 text-sm whitespace-pre-wrap">{preparation.effect}</p>}{preparation.limitations&&<p className="mt-2 text-xs text-muted-foreground">{preparation.limitations}</p>}{readIngredientProfile(draft.properties)&&<div className="mt-3 space-y-2"><p className="text-xs text-muted-foreground">{productSnapshotStatus(draft.properties,lore,projectId,entry.id)==="stale"?"Saved profile is stale; reapprove before reusing it.":productSnapshotStatus(draft.properties,lore,projectId,entry.id)==="current"?"Approved calculated product profile.":"Manually recorded ingredient profile."}</p><IngredientLoreSummary properties={draft.properties} includeParts={false}/></div>}<Button type="button" variant="outline" size="sm" className="mt-3" disabled={status==="saving"} onClick={()=>openStudio({id:"alchemist",label:"Open in Alchemist",studio:"alchemist"})}>Open preparation workbench</Button></EntrySection>}
          {["religion","deity"].includes(draft.type)&&<EntrySection id="faith-forge" hidden={sectionHidden("faith-forge")} title="Faith & mythology"><DomainForge key={entry.id+":faith"} domain="faith" projectId={projectId} entry={{...entry,type:draft.type,name:draft.name,is_secret:secret}} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} beforeSave={flush}/></EntrySection>}
          {["species","fauna","flora","biome","region"].includes(draft.type)&&<EntrySection id="ecology-forge" hidden={sectionHidden("ecology-forge")} title="Bestiary & ecological relationships"><DomainForge key={entry.id+":ecology"} domain="ecology" projectId={projectId} entry={{...entry,type:draft.type,name:draft.name,is_secret:secret}} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} beforeSave={flush}/></EntrySection>}
          {["species","fauna"].includes(draft.type)&&<EntrySection id="specimen-catalogue" hidden={sectionHidden("specimen-catalogue")} title="Cadaver & scientific specimen catalogue">{draft.type==="fauna"&&<p className="mb-3 text-xs text-muted-foreground">Individual observations belong here. Manage usable fictional components and numerical properties in <a href="#creature-materials" className="text-primary underline">Harvestable materials</a>.</p>}<SpecimenCatalogue key={entry.id} projectId={projectId} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/>{draft.type==="fauna"&&<div className="mt-4"><SpeciesScientificView subjectType="fauna" projectId={projectId} entryId={entry.id} name={draft.name} coverPath={coverPath} properties={draft.properties} onBeforeGenerate={reading||!canEdit?undefined:flush} onCalloutsChange={reading||!canEdit?undefined:(path,labels)=>update({properties:setAnatomyCallouts(latest.current.properties,path,labels)})}/></div>}</EntrySection>}
          {draft.type==="fauna"&&<EntrySection id="creature-materials" hidden={sectionHidden("creature-materials")} title="Harvestable materials & alchemy" loadOn="open"><CreatureMaterials projectId={projectId} entryId={entry.id} entries={lore} properties={draft.properties} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {["artefact","instrument","settlement","landmark","civilisation","faction"].includes(draft.type)&&<EntrySection id="artisan-forge" hidden={sectionHidden("artisan-forge")} title="Artisan & architecture"><DomainForge key={entry.id+":artisan"} domain="artisan" projectId={projectId} entry={{...entry,type:draft.type,name:draft.name,is_secret:secret}} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} beforeSave={flush}/></EntrySection>}
          {(commerceTypes as readonly string[]).includes(draft.type)&&<EntrySection id="commerce-forge" hidden={sectionHidden("commerce-forge")} title="Commerce & economic systems"><CommerceForge key={entry.id} projectId={projectId} entry={{...entry,type:draft.type,name:draft.name,is_secret:secret}} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} onChange={properties=>update({properties})} beforeSave={flush}/></EntrySection>}

          {characterWorkspace && <EntrySection id="appearance-notes" hidden={sectionHidden("appearance-notes")} loadOn="open" title="Additional appearance notes"><CharacterAppearanceNotes properties={draft.properties} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {["character","ruler"].includes(draft.type) && <EntrySection id="anatomical-markings" hidden={sectionHidden("anatomical-markings")} title="Anatomical markings & injury history"><AnatomicalMarkingEditor projectId={projectId} entryId={entry.id} coverPath={coverPath} properties={draft.properties} readOnly={reading||!canEdit} onChange={properties=>update({properties})} /></EntrySection>}
          {draft.type==="species"&&<EntrySection id="species-inheritance" hidden={sectionHidden("species-inheritance")} title="Species inheritance"><BloodlineDesigner key={entry.id} properties={draft.properties} speciesMode readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {["character","ruler"].includes(draft.type) && <EntrySection id="family-lineage" hidden={sectionHidden("family-lineage")} loadOn="visible" title="Family lineage, bloodlines & offspring"><CharacterLineagePanel key={entry.id} projectId={projectId} entryId={entry.id} name={draft.name} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} secret={secret} onChange={properties=>update({properties})} onBeforeCreate={flush}/></EntrySection>}
          {characterWorkspace&&<EntrySection id="character-personality" hidden={sectionHidden("character-personality")} loadOn="visible" title="Personality & speaking style"><CharacterPersonality entries={lore} properties={draft.properties} type={draft.type} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {characterWorkspace&&canEdit&&<EntrySection id="character-conversation" hidden={sectionHidden("character-conversation")} loadOn="visible" title="Speak with character"><CharacterConversation key={entry.id} historicalLaunch={historyInterview} projectId={projectId} entryId={entry.id} homeRealmId={draft.realm_id} name={draft.name} properties={draft.properties} onBeforeSend={flush} onApproveDiscovery={discovery=>{if(!canEdit)throw new Error("Editing is unavailable.");update({properties:appendApprovedDiscovery(latest.current.properties,discovery)});}}/>{!reading&&<details className="mt-4 rounded border p-3"><summary className="cursor-pointer font-medium text-sm">Group conversation</summary><div className="mt-3"><GroupConversation projectId={projectId} entryId={entry.id} entries={lore} beforeSend={flush}/></div></details>}</EntrySection>}
          {characterWorkspace&&<EntrySection id="character-voice" hidden={sectionHidden("character-voice")} loadOn="open" title="Voice identity & audition"><CharacterVoice key={entry.id} projectId={projectId} entryId={entry.id} properties={draft.properties} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {hasSound&&<EntrySection id="sound-forge" hidden={sectionHidden("sound-forge")} title="Saved sound brief"><p className="text-sm">{SOUND_LABELS[readSoundBrief(draft.properties,draft.type).kind]}</p><p className="text-xs text-muted-foreground mt-1">Edit the brief and create audio in Audio Studio.</p>{studioActions.some(a=>a.id==="sounds")&&<Button type="button" variant="outline" size="sm" className="mt-3" disabled={status==="saving"} onClick={()=>openStudio(studioActions.find(a=>a.id==="sounds")!)}>Open Sound Forge</Button>}</EntrySection>}
          {hasMusic&&<EntrySection id="music-forge" hidden={sectionHidden("music-forge")} title="Saved music brief"><p className="text-sm">{readMusicBrief(draft.properties).genre} · {readMusicBrief(draft.properties).mood}</p><p className="mt-1 text-xs text-muted-foreground capitalize">{readSongPlan(draft.properties).purpose.replace(/-/g," ")} · Compose and review music in Audio Studio.</p>{studioActions.some(a=>a.id==="music")&&<Button type="button" variant="outline" size="sm" className="mt-3" disabled={status==="saving"} onClick={()=>openStudio(studioActions.find(a=>a.id==="music")!)}>Open Music Studio</Button>}</EntrySection>}

          {characterWorkspace&&canEdit&&<EntrySection id="character-life-timeline" hidden={sectionHidden("character-life-timeline")} loadOn="visible" title="Life timeline"><CharacterLifeTimeline projectId={projectId} entry={{...entry,type:draft.type,name:draft.name,start_year:draft.start_year,end_year:draft.end_year,realm_id:draft.realm_id,is_secret:secret}} properties={draft.properties} entries={lore} onChange={reading||!canEdit?undefined:properties=>update({properties})} onInterview={year=>{setHistoryInterview(old=>({year,sequence:(old?.sequence??0)+1}));openEntrySection("character-conversation");}} onPortrait={reading?undefined:stageId=>{setHistoryPortrait(old=>({stageId,sequence:(old?.sequence??0)+1}));openEntrySection("cover-artwork");}} onOpenSection={openEntrySection}/></EntrySection>}
          {characterWorkspace&&<EntrySection id="character-memories" hidden={sectionHidden("character-memories")} loadOn="visible" title="Past events & memories"><CharacterMemories projectId={projectId} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {characterWorkspace&&<EntrySection id="character-knowledge" hidden={sectionHidden("character-knowledge")} loadOn="visible" title="Knowledge & beliefs"><CharacterKnowledge key={entry.id} properties={draft.properties} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {characterWorkspace&&!reading&&canEdit&&<EntrySection id="event-impact" hidden={sectionHidden("event-impact")} loadOn="open" title="Review event consequences"><EventImpactPanel projectId={projectId} entryId={entry.id} entries={lore} beforeReview={flush} onApply={applyImpact}/></EntrySection>}
          {["character","ruler"].includes(draft.type) && <EntrySection id="character-evolution" hidden={sectionHidden("character-evolution")} loadOn="visible" title="Life stages & evolution"><CharacterEvolutionPanel key={entry.id} projectId={projectId} entryId={entry.id} properties={draft.properties} entries={lore} readOnly={reading||!canEdit} onChange={properties=>update({properties})}/></EntrySection>}
          {["character","ruler"].includes(draft.type) && <EntrySection id="visual-dna" hidden={sectionHidden("visual-dna")} loadOn="visible" title="Visual DNA"><VisualDNAPanel properties={draft.properties} inherited={inheritedTraits} readOnly={reading||!canEdit} onChange={properties=>update({properties})} /></EntrySection>}
          {["character","ruler"].includes(draft.type) && <EntrySection id="identity" hidden={sectionHidden("identity")} title="Identity sheet & references"><CharacterIdentitySheet sheetLaunch={sheetLaunch} projectId={projectId} entryId={entry.id} name={draft.name} coverPath={coverPath} properties={draft.properties} inherited={inheritedTraits} readOnly={reading||!canEdit} canGenerate={artworkSpec(shape).kind === "portrait" && !artworkSpec(shape).transparent} onBeforePin={flush} onApprove={async (key,value) => { if (reading) throw new Error("Editing is unavailable."); if (latest.current.properties.some(p=>p.key===key && p.value)) throw new Error("This slot is already pinned."); clearTimeout(timer.current); const next={...latest.current,properties:setIdentityValue(latest.current.properties,key,value)}; latest.current=next; setDraft(next); await save(true); }} onChange={(key,value) => { if (!reading) update({properties:setIdentityValue(latest.current.properties,key,value)}); }} /></EntrySection>}
          {humanoid && CULTURE_TYPES.includes(draft.type) && <EntrySection id="smart-wardrobe" hidden={sectionHidden("smart-wardrobe")} title="Smart wardrobe & outfit builder"><SmartWardrobeLibrary key={entry.id} projectId={projectId} entryId={entry.id} properties={draft.properties} entries={lore} readOnly={reading} secret={secret} onChange={properties=>update({properties})} onBeforeCreate={flush}/></EntrySection>}
          {characterWorkspace&&wardrobeAvailable&&!reading&&<EntrySection id="wardrobe-design" hidden={sectionHidden("wardrobe-design")} title="Wardrobe design"><WardrobePanel entryId={entry.id} properties={draft.properties} onChange={properties=>update({properties})} onGenerate={requestOutfit} hasFigure={Boolean(draft.properties.find(p=>p.key===FIGURE_KEY)?.value)}/></EntrySection>}
          {draft.type==="artefact"&&wardrobeAssetKind(draft.properties)&&<EntrySection id="wardrobe-asset" hidden={sectionHidden("wardrobe-asset")} title="Wardrobe asset"><WardrobeAssetDetails properties={draft.properties} readOnly={reading} onChange={properties=>update({properties})}/></EntrySection>}
          <EntrySection id="gallery" hidden={sectionHidden("gallery")} title="Gallery" onOpenChange={setGalleryOpen}><LoreGallery active={galleryOpen&&!sectionHidden("gallery")} projectId={projectId} entryId={entry.id} name={draft.name} entry={{ cover_path: coverPath, properties: draft.properties }} canEdit={!reading && canEdit} onCover={galleryCover} onRemove={removeGalleryImages} /></EntrySection>
          {hasLinkedFacts&&<EntrySection id="linked-lore" hidden={sectionHidden("linked-lore")} title="Linked lore"><LinkedLoreFields projectId={projectId} facts={linkedFacts} readOnly={reading||!canEdit} loading={linkedPending} error={linkedError} onLink={openLinkedRelationship} onNote={(key,value)=>update({properties:setProp(latest.current.properties,key,value)})}/></EntrySection>}

          <div hidden={sectionHidden("deep-dive")} className={sectionHidden("deep-dive")?"hidden":undefined}><DeepDivePacks type={draft.type} properties={draft.properties} entries={lore} readOnly={reading} onChange={(properties) => update({ properties })} /></div>
        </div>
        <div className="contents">
          {!reading && <EntrySection id="generation-intelligence" hidden={sectionHidden("generation-intelligence")} loadOn="visible" title="Generation intelligence"><GenerationIntelligence projectId={projectId} entry={{name:draft.name,type:draft.type,summary:draft.summary,properties:draft.properties,body_text:extractText(draft.body)}} /></EntrySection>}
          {reading ? (readerArtwork && <EntrySection id="reader-artwork" hidden={sectionHidden("reader-artwork")} title="Artwork"><ReaderArtwork name={draft.name} properties={draft.properties} humanoid={humanoid} /></EntrySection>) : <>
            {humanoid && CULTURE_TYPES.includes(draft.type) && <EntrySection id="figure-wardrobe" hidden={sectionHidden("figure-wardrobe")} title="Figure & clothing generation"><FigureCreator launchRequest={sparkLaunch.figure} projectId={projectId} entryId={entry.id} name={draft.name} properties={draft.properties} onCommit={commitBanner} outfitRequest={outfitRequest} onBeforeGenerate={flush} /></EntrySection>}
            {BANNER_GROUPS.includes(draft.type) && <EntrySection id="heraldry" hidden={sectionHidden("heraldry")} title="Heraldry"><BannerCreator launchRequest={sparkLaunch.banner} projectId={projectId} entryId={entry.id} name={draft.name} properties={draft.properties} onCommit={commitBanner} onBeforeGenerate={flush} /></EntrySection>}
            <EntrySection id="map-token" hidden={sectionHidden("map-token")} title="Token"><TokenCreator launchRequest={sparkLaunch.token} projectId={projectId} entryId={entry.id} name={draft.name} type={draft.type} coverPath={coverPath} properties={draft.properties} onCommit={commitToken} onBeforeGenerate={flush} /></EntrySection>
            <EntrySection id="active-period" hidden={sectionHidden("active-period")} title={T.category === "History" ? "When" : "Active period"}>
              {dateRealmsLoading||dateContext.isLoading?<p className="text-xs text-muted-foreground">Loading local calendars…</p>:dateRealmsError||dateContext.isError?<p role="alert" className="text-xs text-destructive">World calendars could not be loaded; dates have not changed.</p>:<LoreDateEditor key={entry.id+":"+String(draft.realm_id)+":"+String(draft.start_year)+":"+String(draft.end_year)} dates={draft} realms={dateRealms} calendars={dateContext.data?.calendars??[]} anchors={dateContext.data?.anchors??[]} readOnly={!canEdit} onChange={update}/>}
            </EntrySection>
          </>}
          <EntrySection id="entry-tags" hidden={sectionHidden("entry-tags")} title="Tags"><TagEditor projectId={projectId} entryId={entry.id} entry={shape} label={T.label} tags={draft.tags} onChange={(tags) => update({ tags })} readOnly={reading} onBeforeSpark={flush} /></EntrySection>
          {resourceEditor && (() => { const have = resourcesOf(draft.properties); return (
          <EntrySection id="resources" hidden={sectionHidden("resources")} title={["region", "biome", "territory"].includes(draft.type) ? "Natural resources & forage" : "Exports & trade"}>
            <p className="mt-1 text-xs text-muted-foreground">{["region", "biome", "territory"].includes(draft.type) ? "What the land yields — shown on the map's Economy view." : "What its markets sell — shown on the map's Economy & trade view."}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{RESOURCES.map((r) => { const on = have.includes(r.id); return (
              <button key={r.id} type="button" aria-pressed={on} onClick={() => update({ properties: toggleResource(draft.properties, r.id) })}
                className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition", on ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:border-primary")}>
                <r.icon className="h-3.5 w-3.5" />{r.label}</button>); })}</div>
          </EntrySection>); })()}
          <EntrySection id="connections" hidden={sectionHidden("connections")} loadOn="visible" title="Connections"><RelationshipsPanel projectId={projectId} entryId={entry.id} scope={characterWorkspace?"other":"all"} readOnly={reading||!canEdit} launch={relationshipLaunch} />{characterWorkspace&&canEdit&&<div className="mt-4 border-t pt-4"><h3 className="mb-2 font-medium">Personal attitudes &amp; relationship history</h3><CharacterAttitudes projectId={projectId} entryId={entry.id} entries={lore} properties={draft.properties} readOnly={reading} onChange={properties=>update({properties})}/></div>}</EntrySection>
          {T.geographic&&<EntrySection id="atlas-facts" hidden={sectionHidden("atlas-facts")} title="Atlas · locations & measurements" loadOn="open"><EntryAtlasFacts projectId={projectId} entryId={entry.id} type={draft.type}/></EntrySection>}
          <EntrySection id="appears" hidden={sectionHidden("appears")} loadOn="open" title="Appears in"><EntryPoints projectId={projectId} entry={entry} name={draft.name} type={draft.type} includeMaps={!T.geographic} /></EntrySection>
          {!reading && <>
            <EntrySection id="own-fields" hidden={sectionHidden("own-fields")} title="Your own fields">
              <p className="mt-1 text-xs text-muted-foreground">Anything the guided fields don't cover. Save them as a template to offer them on every {T.label.toLowerCase()}.</p>
              {repeatedFields.length>0&&<div className="mt-2 space-y-2 rounded border p-2 text-xs"><p className="font-medium">Repeated saved fields</p>{repeatedFields.map(f=><details key={f.key}><summary>{f.key}: {f.conflict?"different saved values — review":"identical values repeated"}</summary>{f.values.map((v,i)=><p key={i} className="whitespace-pre-wrap break-words rounded border p-1">{v||"(empty)"}</p>)}</details>)}{redundantFields>0&&canEdit&&<Button size="sm" variant="outline" onClick={()=>{if(window.confirm("Remove "+redundantFields+" byte-identical field rows? All distinct values and internal fields are retained."))update({properties:cleanedFields});}}>Remove identical copies ({redundantFields})</Button>}<p className="text-muted-foreground">Distinct values, case-sensitive keys and internal fields are not merged. Review conflicts in the source record.</p></div>}
              <div className="mt-2 space-y-2">
                {draft.properties.map((p, i) => (
                  (!p.key || isOwnField(p.key)) && <div key={i} className="flex gap-1.5">
                    <Input value={p.key} placeholder="Field" aria-label="Field name" className="w-28 shrink-0 text-muted-foreground" onChange={(e) => update({ properties: draft.properties.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) })} />
                    <Input value={p.value} placeholder="Value" aria-label={`${p.key || "Field"} value`} onChange={(e) => update({ properties: draft.properties.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
                    <button aria-label="Remove field" onClick={() => update({ properties: draft.properties.filter((_, j) => j !== i) })} className="px-1 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2"><Button size="sm" variant="ghost" disabled={!canEdit||draft.properties.some(p=>!p.key.trim())} onClick={() => update({ properties: [...draft.properties, { key: "", value: "" }] })}>+ Add field</Button><SaveCustomFieldsTemplate projectId={projectId} type={draft.type} keys={looseKeys} disabled={!canEdit}/></div>
              </div>
            </EntrySection>
            <EntrySection id="revisions" hidden={sectionHidden("revisions")} loadOn="open" title="Revision history"><Revisions entry={entry} onRestore={(s) => { setDraft((d) => ({ ...d, ...s })); setStatus("dirty"); clearTimeout(timer.current); timer.current = setTimeout(save, 50); }} /></EntrySection>
          </>}
        </div>
      </div>
      <LoreWorkspaceFooter pages={workspacePages} value={currentPage.id} onChange={chooseWorkspacePage} disabled={deleting}/>
    </div>
  );
}

/** Reader mode artwork: figure (with its clothing layer), heraldry and token, read-only. */
function ReaderArtwork({ name, properties, humanoid }: { name: string; properties: Property[]; humanoid: boolean }) {
  const figure = humanoid ? properties.find((p) => p.key === FIGURE_KEY)?.value || null : null;
  const { data: figureUrl } = useSignedUrl(figure);
  const { data: clothingUrl } = useSignedUrl(humanoid ? outfitPath(properties) : null);
  const { data: bannerUrl } = useSignedUrl(bannerPath(properties));
  const { data: tokenUrl } = useSignedUrl(tokenPath(properties));
  if (!figureUrl && !bannerUrl && !tokenUrl) return null;
  return (
    <div className="space-y-5">
      {figureUrl && <div><p className="eyebrow">Figure</p><div className="relative mx-auto mt-2 h-64 w-fit max-w-full"><img src={figureUrl} alt={`${name} figure`} className="h-full w-auto max-w-full object-contain" />{clothingUrl && <img src={clothingUrl} alt="" className="absolute inset-0 h-full w-full object-contain" />}</div></div>}
      {bannerUrl && <div><p className="eyebrow">Heraldry</p><img src={bannerUrl} alt={`${name} banner`} className="mx-auto mt-2 h-40 w-auto max-w-full object-contain" /></div>}
      {tokenUrl && <div><p className="eyebrow">Token</p><TokenCircle diameter="preview" className="mx-auto mt-2 flex"><img src={tokenUrl} alt={`${name} token`} className="h-full w-full object-contain"/></TokenCircle></div>}
    </div>
  );
}

function SaveStatus({ status }: { status: string }) {
  const map = {
    saved: [Check, "Saved"], saving: [Loader2, "Saving…"], dirty: [Loader2, "Editing…"], error: [AlertCircle, "Not saved — name required or connection lost"],
  } as const;
  const [Icon, label] = map[status as keyof typeof map];
  return <span role="status" aria-live="polite" className={cn("inline-flex max-w-full items-center gap-1.5 text-xs", status === "error" ? "text-destructive" : "text-muted-foreground")}><Icon className={cn("h-3.5 w-3.5", status === "saving" && "animate-spin")} />{label}</span>;
}

function Cover({ projectId, entryId, path, onPath, readOnly, artwork }: { projectId: string; entryId: string; path: string | null; onPath: (p: string | null) => void; readOnly: boolean; artwork: React.ReactNode }) {
  const qc = useQueryClient();
  const { data: url } = useSignedUrl(path);
  const input = useRef<HTMLInputElement>(null);
  async function onFile(f?: File) {
    if (!f) return;
    if (!ALLOWED_IMAGE_TYPES.slice(0, 3).includes(f.type) || f.size > MAX_UPLOAD_BYTES) return toast.error("Use a PNG, JPG or WebP under 25 MB.");
    const p = `${projectId}/covers/${entryId}-${Date.now()}.${f.type.split("/")[1]}`;
    const up = await supabase.storage.from("project-files").upload(p, f, { contentType: f.type });
    if (up.error) return toast.error(up.error.message);
    await setCover(p);
  }
  async function setCover(p: string | null) {
    const { error } = await supabase.from("lore_entries").update({ cover_path: p }).eq("id", entryId);
    if (error) return toast.error(error.message);
    onPath(p); qc.invalidateQueries({ queryKey: qk.entry(entryId) }); qc.invalidateQueries({ queryKey: qk.lore(projectId) }); qc.invalidateQueries({ queryKey: galleryKey(entryId) });
  }
  if (readOnly) return url ? <div className="mt-4 overflow-hidden rounded-lg border bg-muted/20"><img src={url} alt="" className="h-40 w-full object-contain sm:h-56 md:h-72" /></div> : null;
  return (
    <div className="mt-4">
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      {url && <Button asChild variant="ghost" className="h-auto w-full overflow-hidden rounded-lg border bg-muted/20 p-0"><button aria-label="Replace cover image" onClick={() => input.current?.click()}><img src={url} alt="" className="h-36 w-full object-contain sm:h-48 md:h-64" /></button></Button>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => input.current?.click()} className="text-muted-foreground"><ImagePlus />{url ? "Upload a different cover" : "Upload cover image"}</Button>
        {artwork}
        {url && <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setCover(null)}><X />Remove cover</Button>}
      </div>
    </div>
  );
}

function Revisions({ entry, onRestore }: { entry: LoreEntry; onRestore: (s: Partial<Draft>) => void }) {
  const [open, setOpen] = useState(false);
  const { data = [] } = useQuery({
    queryKey: qk.revisions(entry.id), enabled: open,
    queryFn: async () => (await supabase.from("revisions").select("*").eq("lore_entry_id", entry.id).order("created_at", { ascending: false }).limit(20)).data ?? [],
  });
  return (
    <div>
      <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><History className="h-4 w-4" />Version history</button>
      {open && <ul className="mt-2 space-y-1.5">
        {data.length === 0 && <li className="text-sm text-muted-foreground">No earlier versions yet.</li>}
        {data.map((r) => { const s = r.snapshot as Record<string, unknown>; return (
          <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">{new Date(r.created_at).toLocaleString()} · {String(s.name)}</span>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => onRestore({ name: String(s.name), summary: (s.summary as string) ?? null, body: (s.body as JSONContent) ?? null, properties: (s.properties as Property[]) ?? [], tags: (s.tags as string[]) ?? [], ...(typeof s.start_year==="number"||s.start_year===null?{start_year:s.start_year}:{}), ...(typeof s.end_year==="number"||s.end_year===null?{end_year:s.end_year}:{}), ...(typeof s.realm_id==="string"||s.realm_id===null?{realm_id:s.realm_id}:{}) })}>Restore</Button>
          </li>); })}
      </ul>}
    </div>
  );
}
