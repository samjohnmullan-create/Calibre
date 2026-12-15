import {BlankMapForm} from "@/components/ek/atlas/BlankMapForm";
import {readResolvedAtlasLore} from "@/lib/ek/geographic-realm-data";
import {applyReviewedWaterNames} from "@/lib/ek/atlas-named-water";
import {readNamedWorldImport,prepareNamedImportLayers,saveNamedWorldFeatures} from "@/lib/ek/atlas-named-world-import-data";
import {assertNamedWorldTarget,type NamedWorldImport} from "@/lib/ek/atlas-named-world-import";
import {loreOverlayDefinitions,loreOverlayKinds,validateLorePlacements,bindableLore,type BindableLore} from "@/lib/ek/atlas-lore-bindings";
import {acceptedPhysicalBasis} from "@/lib/ek/atlas-layer-model";
import { cleanLatitudes, climatePath } from "@/lib/ek/climate";
import { elevationPath } from "@/lib/ek/elevation";
import { worldPlanPath, type WorldPlan } from "@/lib/ek/world-plan";
import type { ProposedRegion } from "@/lib/ek/world-regions";
import { mapIdentityFromLore } from "@/lib/ek/map-lore";
import { adjacentAtlasImportStep, atlasImportSteps, type AtlasImportStep } from "@/lib/ek/atlas-import-steps";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload, Check, X, Undo2, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES, createEntry, qk, readImageSize, uploadMapImage, useLoreIndex, useMaps, useRealms, useSignedUrl, type MapRow } from "@/lib/ek/api";
import { fitTransform, coverageFromAffine, bbox, type Anchor, type Pt, type Rect } from "@/lib/ek/geometry";
import { coverageOf, descendants } from "@/lib/ek/maps";
import { MAP_SCALES } from "@/lib/ek/lore-types";
import { MapViewport, useViewport } from "@/components/ek/atlas/MapViewport";
import { EntryPicker } from "@/components/ek/EntryPicker";
import { GenerateWorldPanel } from "@/components/ek/ai/GenerateWorldPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/p/$projectId/atlas/import")({
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { mapId?: string; parent?: string; create?: boolean; blank?: boolean } => ({ ...(s.blank===true||s.blank==="true"?{blank:true}:{}), ...(s.create === true || s.create === "true" ? { create: true } : {}), ...(typeof s.mapId === "string" ? { mapId: s.mapId } : {}), ...(typeof s.parent === "string" ? { parent: s.parent } : {}) }),
  head: () => ({ meta: [{"title": "Map builder — Forge & Ink"}, {"name": "description", "content": "Create or import a world map and connect it to your atlas."}, {"property": "og:title", "content": "Map builder — Forge & Ink"}, {"property": "og:description", "content": "Create or import a world map and connect it to your atlas."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: ImportWizard,
});

const scaleToType: Record<string, string> = { world: "world", continent: "continent", kingdom: "kingdom", region: "region", province: "region", settlement: "settlement", district: "landmark", building: "landmark", other: "landmark" };

function ImportWizard() {
  const { projectId } = Route.useParams();
  const { mapId: editId, parent: parentParam, create, blank } = Route.useSearch();
  const { data: maps = [] } = useMaps(projectId);
  const { data: realms = [] } = useRealms(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const editing = maps.find((m) => m.id === editId);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [step, setStep] = useState<AtlasImportStep>(editId ? "details" : "source");
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [name, setName] = useState(""); const [desc, setDesc] = useState("");
  const [scale, setScale] = useState("world");
  const [realmId, setRealmId] = useState<string>("");
  const [newRealm, setNewRealm] = useState("");
  const [parentId, setParentId] = useState<string>(parentParam ?? "none");
  const [rect, setRect] = useState<Rect | null>(null);
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const [loreId, setLoreId] = useState<string | null>(null);
  const [createLore, setCreateLore] = useState(true);
  const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState<{ styleRef: string; brief: string; spanKm?: number; landmasses?: [number, number][][]; regions?: ProposedRegion[]; latitudes?: { north: number; south: number }; worldPlan?: WorldPlan } | null>(null);
  const loaded = useRef(false),finishing=useRef(false);
  const namedWorld=gen?.worldPlan?.generationOverlays?.namedGeography;

  const { data: editUrl } = useSignedUrl(editing?.image_path);
  useEffect(() => {
    if (!editing || loaded.current) return; loaded.current = true;
    setName(editing.name); setDesc(editing.description ?? ""); setScale(editing.scale); setRealmId(editing.realm_id ?? "");
    setParentId(editing.parent_map_id ?? "none"); setLoreId(editing.lore_entry_id); setCreateLore(!editing.lore_entry_id);
    if (editing.width && editing.height) setDims({ w: editing.width, h: editing.height });
    if (!editing.image_path) setStep("source");
    const cov = coverageOf(editing); if (cov) setRect(bbox(cov));
    supabase.from("map_anchors").select("*").eq("map_id", editing.id).then(({ data }) => setAnchors((data ?? []).map((a) => ({ child: [a.child_x, a.child_y], parent: [a.parent_x, a.parent_y] }))));
  }, [editing]);
  useEffect(() => { if (!realmId && realms[0] && !editId) setRealmId(realms[0].id); }, [realms, realmId, editId]);
  useEffect(() => { const p = maps.find((m) => m.id === parentParam); if (p && !editId) { setRealmId(p.realm_id ?? ""); } }, [maps, parentParam, editId]);

  const parent = maps.find((m) => m.id === parentId);
  const imgUrl = preview ?? editUrl ?? null;
  const fit = useMemo(() => fitTransform({ anchors, coverage: rect, childSize: dims ?? undefined, parentSize: parent?.width ? { w: parent.width, h: parent.height! } : undefined }), [anchors, rect, dims, parent]);
  const blocked = editId ? descendants(maps, editId) : new Set<string>();
  const building = !!create && !editId;
  const steps = atlasImportSteps({ building, editing: !!editId, needsImage: !editing?.image_path, hasParent: !!parent });
  const stepIndex = steps.findIndex(item => item.id === step);
  useEffect(() => { stepHeading.current?.focus({ preventScroll: true }); stepHeading.current?.scrollIntoView({ block: "start" }); }, [step]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function useExistingLore(id: string) {
    const entry = lore.find((e) => e.id === id);
    if (!entry) return;
    const identity = mapIdentityFromLore(entry);
    setLoreId(identity.loreId); setCreateLore(identity.createLore); setName(identity.name); setDesc(identity.description); setRealmId(identity.realmId); setScale(identity.scale);
  }
  function useGenerated(f: File, meta: NonNullable<typeof gen> & { loreEntryId?: string }) {
    void pick(f, meta);
  }

  async function pick(f?: File, meta?: NonNullable<typeof gen> & { loreEntryId?: string }) {
    if (!f) return;
    if (!ALLOWED_IMAGE_TYPES.includes(f.type)) return toast.error("Please choose a PNG, JPG, WebP or SVG image.");
    if (f.size > MAX_UPLOAD_BYTES) return toast.error("Maps can be up to 25 MB.");
    try {
      const d = await readImageSize(f);
      setDims(d); setFile(f); setPreview(URL.createObjectURL(f)); setGen(meta ?? null);
      if (meta?.loreEntryId) useExistingLore(meta.loreEntryId);
      else if (!name) setName(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
      const linked=meta?.worldPlan?.generationOverlays?.lorePlacements,named=meta?.worldPlan?.generationOverlays?.namedGeography,linkedRealm=named?.realmId??(linked?.items.length?linked.realmId:undefined);
      if(linkedRealm){setRealmId(linkedRealm);setScale("world");setParentId("none");if(named){setLoreId(named.worldEntryId);setCreateLore(false);const existing=lore.find(e=>e.id===named.worldEntryId);if(existing)setName(existing.name);else setName(f.name.replace(/\.[^.]+$/,""));}else{const existing=lore.find(e=>e.id===meta?.loreEntryId&&e.type==="world"&&bindableLore(e,linkedRealm));if(!existing){setLoreId(null);setCreateLore(false);}}}
      if (!editId || !editing?.image_path) setStep("details");
    } catch (e) { toast.error((e as Error).message); }
  }

  async function finish(quick = false) {
    if (!name.trim()) return toast.error("Give the map a name.");
    if(finishing.current)return;
    finishing.current=true;setBusy(true);
    let createdNamedMap:string|null=null;
    const createdPaths:string[]=[];
    try {
      let realm = realmId || null;
      const placements=gen?.worldPlan?.generationOverlays?.lorePlacements,named=gen?.worldPlan?.generationOverlays?.namedGeography,sites=gen?.worldPlan?.generationOverlays?.namedSites,routes=gen?.worldPlan?.generationOverlays?.namedRoutes,water=gen?.worldPlan?.generationOverlays?.namedWater;
      let manifest:NamedWorldImport|undefined,preparedLayers:Map<string,string>|undefined;
      if(named&&gen?.worldPlan){
        if(!file||!dims||Math.abs(dims.w/dims.h-2)>.02)throw Error("Named worlds require their reviewed 2:1 globe artwork.");
        assertNamedWorldTarget(gen.worldPlan,{realmId:realm,worldEntryId:loreId,scale,parentId:parentId==="none"?null:parentId,editing:!!editId});
        manifest=await readNamedWorldImport(supabase,projectId,gen.worldPlan);
        if(manifest.omitted.length&&!window.confirm(manifest.linkedIdentities+" named lore identities will be linked, but "+manifest.omitted.length+" geographic records have no reviewed imported geometry. They remain in lore. Finish with these omissions, or cancel and return to the World Inspector?")){setBusy(false);return;}
        preparedLayers=await prepareNamedImportLayers(supabase,projectId,manifest);
      }else if(sites||routes||water)throw Error("Named places, routes and waters require their reviewed named world.");
      let placementEntries:BindableLore[]=[];
      if(!manifest&&placements?.items.length){
        if(realm!==placements.realmId||parentId!=="none"||scale!=="world")throw Error("Import the linked placements as a top-level world map in their selected world calendar.");
        const ids=[...new Set([...placements.items.map(i=>i.entryId),...(loreId?[loreId]:[])])];
        placementEntries=(await readResolvedAtlasLore(supabase,projectId,true)).filter(e=>ids.includes(e.id));
        validateLorePlacements(placements,placementEntries,gen?.worldPlan);
        if(loreId&&!placementEntries.some(e=>e.id===loreId&&e.type==="world"&&bindableLore(e,placements.realmId)))throw Error("Select an existing canonical world in this calendar, or remove the world identity link.");
      }
      if (!realm && newRealm.trim()) {
        const { data, error } = await supabase.from("realms").insert({ project_id: projectId, name: newRealm.trim(), kind: "world" }).select("id").single();
        if (error) throw error; realm = data.id; qc.invalidateQueries({ queryKey: qk.realms(projectId) });
      }
      const pid = parentId === "none" ? null : parentId;
      const useFit = pid && !quick ? fit : { matrix: null, status: "uncalibrated" as const, error: null };
      let entryId = loreId;
      if (!quick && !entryId && createLore) {
        const e = await createEntry({ project_id: projectId, name: name.trim(), type: scaleToType[scale] ?? "region", realm_id: realm, summary: desc || null });
        entryId = e.id;
        const parentLore = parent?.lore_entry_id;
        if (parentLore) await supabase.from("entity_relationships").insert({ project_id: projectId, source_id: e.id, target_id: parentLore, rel_type: "located_within" });
      }
      const row = {
        project_id: projectId, name: name.trim(), description: desc || null, scale, realm_id: realm, parent_map_id: pid,
        lore_entry_id: entryId, transform: useFit.matrix as never, coverage: (useFit.matrix ? coverageFromAffine(useFit.matrix) : null) as never,
        calibration_status: useFit.status, calibration_error: useFit.error,
        ...(gen && file ? { generated: true, style_ref: gen.styleRef, ...(gen.spanKm && !pid ? { span_km: gen.spanKm } : {}) } : {}),
      };
      let id = editId;
      if (editId) {
        const { error } = await supabase.from("maps").update(row).eq("id", editId); if (error) throw error;
      } else {
        const { data, error } = await supabase.from("maps").insert(row).select("id").single(); if (error) throw error; id = data.id;
      }
      if (!id) throw new Error("The map could not be saved.");
      if(manifest)createdNamedMap=id;
      let missingTerrain: string[] = [];
      if (file) {
        let imagePath: string;
        if(manifest){const ext=file.type.split("/")[1].replace("svg+xml","svg").replace("jpeg","jpg");createdPaths.push(projectId+"/maps/"+id+"/v1."+ext);}
        try { imagePath = (await uploadMapImage(projectId, id, file)).path; }
        catch (e) { if (!editId&&!manifest) await supabase.from("maps").delete().eq("id", id); throw e; }
        if(manifest&&!createdPaths.includes(imagePath))createdPaths.push(imagePath);
        if (gen && !editId) {
          const lat = gen.latitudes ? cleanLatitudes(gen.latitudes) : null;
          const elevation = gen.worldPlan ? { ...gen.worldPlan.elevation, sourceImagePath: imagePath } : null;
          const acceptedPlan=gen.worldPlan&&elevation?{...(water?.approved?applyReviewedWaterNames(gen.worldPlan,water):gen.worldPlan),generationOverlays:undefined,sourceImagePath:imagePath,elevation}:null;
          const layerBasis=acceptedPlan&&dims&&dims.w>0&&dims.h>0?acceptedPhysicalBasis(acceptedPlan,dims.w/dims.h,imagePath):undefined;
          const writes = [
            { label: "latitude", path: climatePath(projectId, id), key: "climate-lat", value: lat },
            { label: "world plan", path: worldPlanPath(projectId, id), key: "world-plan", value: acceptedPlan && { ...acceptedPlan, ...(layerBasis?{layerBasis}:{}) } },
            { label: "elevation", path: elevationPath(projectId, id), key: "elevation", value: elevation },
          ].filter(({ value }) => value != null);
          if(manifest)createdPaths.push(...writes.map(w=>w.path));
          const results = await Promise.allSettled(writes.map(async ({ path, key, value }) => {
            const saved = await supabase.storage.from("project-files").upload(path, new Blob([JSON.stringify(value)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
            if (saved.error) throw saved.error;
            qc.setQueryData([key, path], value);
          }));
          missingTerrain = writes.filter((_, index) => results[index].status === "rejected").map(({ label }) => label);
          if(manifest&&missingTerrain.length)throw Error("Could not save required physical data: "+missingTerrain.join(", ")+".");
        }
        if(manifest&&preparedLayers){
          await saveNamedWorldFeatures(supabase,projectId,id!,manifest,preparedLayers);
          qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});qc.invalidateQueries({predicate:q=>q.queryKey[0]==="entryFeatures"});
        }
        if (!manifest&&gen?.worldPlan && gen.regions?.length && !editId && !missingTerrain.includes("world plan")) {
          const layerQuery = await supabase.from("overlay_layers").select("id,locked").eq("project_id",projectId).eq("category","natural").eq("name","Proposed regions").limit(1).maybeSingle();
          let regionLayer=layerQuery.data;
          let failed=!!layerQuery.error;
          if(!regionLayer&&!failed){
            const created=await supabase.from("overlay_layers").insert({project_id:projectId,name:"Proposed regions",category:"natural",color:"#d5b875"}).select("id,locked").single();
            regionLayer=created.data;failed=!!created.error;
          }
          if(regionLayer&&!regionLayer.locked&&!failed){
            const rows=gen.regions.map((r,i)=>({project_id:projectId,map_id:id!,layer_id:regionLayer!.id,kind:"area",geometry:r.geometry as never,label:r.label,note:r.note,style:{border:"dashed",fill:.04,region_proposal:true} as never,sort:i}));
            const saved=await supabase.from("map_features").insert(rows);
            if(saved.error)failed=true;
            else{qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});}
          }else failed=true;
          if(failed)toast.warning("Map saved, but proposed regions could not be saved. Check whether the regions layer is locked.");
        }
        if(!manifest&&gen?.worldPlan?.generationOverlays?.development?.length&&!editId&&!missingTerrain.includes("world plan")){
          const defs=[{id:"resources",category:"economy",name:"Proposed resources",color:"#c9a227"},{id:"settlements",category:"settlements",name:"Proposed settlement sites",color:"#d4a24c"},{id:"infrastructure",category:"infrastructure",name:"Proposed trade routes",color:"#b07a3c"}] as const;
          for(const def of defs){
            const proposals=gen.worldPlan.generationOverlays.development.filter(f=>f.layer===def.id);if(!proposals.length)continue;
            const existing=await supabase.from("overlay_layers").select("id,locked").eq("project_id",projectId).eq("category",def.category).eq("name",def.name).limit(1).maybeSingle();
            let layer=existing.data,failed=!!existing.error;
            if(!layer&&!failed){const created=await supabase.from("overlay_layers").insert({project_id:projectId,name:def.name,category:def.category,color:def.color}).select("id,locked").single();layer=created.data;failed=!!created.error;}
            if(layer&&!layer.locked&&!failed){const rows=proposals.map((f,i)=>({project_id:projectId,map_id:id!,layer_id:layer!.id,kind:f.kind,geometry:f.geometry as never,label:f.label,note:f.note,style:{border:"dashed",development_proposal:true} as never,sort:i}));const written=await supabase.from("map_features").insert(rows);failed=!!written.error;}else failed=true;
            if(failed)toast.warning("Map saved, but "+def.name.toLowerCase()+" could not be imported. The guided draft retains the proposals.");
          }
          qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});
        }
        if(!manifest&&placements?.items.length&&!editId&&!missingTerrain.includes("world plan")){
          let failedCount=0;
          for(const kind of loreOverlayKinds){
            const def=loreOverlayDefinitions[kind],items=placements.items.filter(i=>i.kind===kind);if(!items.length)continue;
            const existing=await supabase.from("overlay_layers").select("id,locked").eq("project_id",projectId).eq("category",def.category).eq("name",def.name).limit(1).maybeSingle();
            let layer=existing.data,failed=!!existing.error;
            if(!layer&&!failed){const created=await supabase.from("overlay_layers").insert({project_id:projectId,name:def.name,category:def.category,color:def.color}).select("id,locked").single();layer=created.data;failed=!!created.error;}
            if(layer&&!layer.locked&&!failed){
              const rows=items.map((item,i)=>({project_id:projectId,map_id:id!,layer_id:layer!.id,lore_entry_id:item.entryId,kind:def.shape,geometry:item.geometry as never,label:null,note:"Reviewed guided Atlas lore placement. Dates use the map's local world calendar.",valid_from:item.from,valid_to:item.to,style:(def.shape==="area"?{fill:.16,border:kind==="culture"?"dashed":"solid"}:def.shape==="line"?{route:"road"}:{}) as never,sort:i}));
              const saved=await supabase.from("map_features").insert(rows);failed=!!saved.error;
            }else failed=true;
            if(failed)failedCount+=items.length;
          }
          if(failedCount)toast.warning(failedCount+" linked lore placements could not be imported. Check locked layers; saved guided revisions retain them.");
          qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});qc.invalidateQueries({predicate:q=>q.queryKey[0]==="entryFeatures"});
        }
        if (gen?.landmasses?.length && !editId && !named) {
          let { data: layer } = await supabase.from("overlay_layers").select("id").eq("project_id", projectId).eq("category", "landmass").limit(1).maybeSingle();
          if (!layer) ({ data: layer } = await supabase.from("overlay_layers").insert({ project_id: projectId, name: "Landmasses", category: "landmass", color: "#a08c5b" }).select("id").single());
          if (layer) {
            const { error: le } = await supabase.from("map_features").insert(gen.landmasses.map((g, i) => ({ project_id: projectId, map_id: id!, layer_id: layer!.id, kind: "area", geometry: g as never, label: i === 0 ? "Main landmass" : `Landmass ${i + 1}`, style: { fill: 0.08 } as never, sort: i })));
            if (le) toast.error("The land outlines could not be saved."); else qc.invalidateQueries({ queryKey: qk.layers(projectId) });
          }
        }
        if (gen) {const generation=await supabase.from("map_generations").insert({ project_id: projectId, map_id: id!, kind: "world", style_ref: gen.styleRef, brief: gen.brief });if(generation.error&&manifest)toast.warning("Map features and terrain saved; the generation history entry could not be recorded.");}
      }
      if (pid && !quick) {
        await supabase.from("map_anchors").delete().eq("map_id", id!);
        if (anchors.length) await supabase.from("map_anchors").insert(anchors.map((a) => ({ project_id: projectId, map_id: id!, child_x: a.child[0], child_y: a.child[1], parent_x: a.parent[0], parent_y: a.parent[1] })));
      }
      qc.invalidateQueries({ queryKey: qk.maps(projectId) }); qc.invalidateQueries({ queryKey: qk.lore(projectId) }); qc.invalidateQueries({ queryKey: qk.rels(projectId) });
      if (missingTerrain.length) toast.warning(`Map saved. Could not save ${missingTerrain.join(", ")}. Open Terrain to recover what’s missing.`);
      else toast.success(manifest?manifest.featureCount+" reviewed map features saved and verified"+(manifest.omitted.length?"; "+manifest.omitted.length+" unplaced lore records retained":""):gen?.worldPlan ? "Map and terrain saved" : gen ? "Artwork saved without proposed terrain" : editId ? "Map updated" : "Map imported");
      createdNamedMap=null;
      navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: id! }, search: { focus: undefined, ...(gen && !editId ? missingTerrain.length ? { terrain: true } : gen.worldPlan ? { seed: true } : {} : {}) } });
    } catch (e) {
      let recovery="";
      if(createdNamedMap){
        // Only compensate for this new, failed import. Existing maps, lore,
        // and project layers are never deleted or changed here.
        try{const removed=await supabase.from("maps").delete().eq("project_id",projectId).eq("id",createdNamedMap).select("id");
          if(removed.error||removed.data?.length!==1)recovery=" A new incomplete map may remain ("+createdNamedMap+"). Inspect it before retrying.";
          else{const paths=[...new Set(createdPaths)];const cleanup=paths.length?await supabase.storage.from("project-files").remove(paths):null;recovery=" The failed new map was removed; your reviewed draft remains saved."+ (cleanup?.error?" Some new upload files could not be cleaned up.":"");}
        }catch{recovery=" The import could not be fully cleaned up. Inspect the new map ("+createdNamedMap+") before retrying.";}
        qc.invalidateQueries({queryKey:qk.maps(projectId)});qc.invalidateQueries({queryKey:qk.layers(projectId)});
      }
      toast.error((e instanceof Error?e.message:"Map import failed.")+recovery);setBusy(false);
    }finally{finishing.current=false;}
  }

  if (blank && !editId && !parentParam) return <BlankMapForm projectId={projectId}/>;

  const next = () => setStep(current => adjacentAtlasImportStep(steps, current, 1));
  const back = () => setStep(current => adjacentAtlasImportStep(steps, current, -1));

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-7xl flex-col px-3 py-5 sm:px-6 lg:px-8">
      {editId
        ? <Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: editId }} search={{ focus: undefined }} className="mb-3 inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Back to map</Link>
        : <Link to="/p/$projectId/atlas" params={{ projectId }} className="mb-3 inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Atlas</Link>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Atlas</p>
          <h1 ref={stepHeading} tabIndex={-1} className="mt-1 scroll-mt-20 font-display text-2xl outline-none sm:text-3xl">{step === "position" ? "Place your map" : step === "align" ? "Align landmarks" : step === "review" ? "Review your map" : editId ? "Map settings" : building && step === "source" ? "Create a map" : step === "source" ? "Import a map" : "Map details"}</h1>
          {step !== "source" && <p className="mt-1 text-sm text-muted-foreground">{step === "review" ? "Check the map and its links, then save it to your Atlas." : step === "position" ? "Choose where this map sits inside its parent." : step === "align" ? "Match landmarks for a more accurate fit, or continue without them." : "Confirm its name, world and lore link in one place."}</p>}
          {step === "source" && !building && <p className="mt-1 text-sm text-muted-foreground">Choose your image, add its details, then save it to your Atlas.</p>}
        </div>
        {!editId && !parentParam && step === "source" && <Button asChild variant="outline"><Link to="/p/$projectId/atlas/import" params={{projectId}} search={{blank:true}}>Draw a world</Link></Button>}
        {!editId && step === "source" && <Button variant="ghost" size="sm" asChild><Link to="/p/$projectId/atlas/import" params={{ projectId }} search={{ ...(parentParam ? { parent: parentParam } : {}), ...(!building ? { create: true } : {}) }}>{building ? "Import an existing map" : "Create a map with Spark"}</Link></Button>}
      </div>
      {!(building && step === "source") && <nav aria-label="Map save progress" className="mt-4"><ol className="flex flex-wrap gap-2 text-xs">
        {steps.map((item, index) => <li key={item.id} aria-current={item.id === step ? "step" : undefined} className={cn("flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5", item.id === step ? "border-primary bg-primary/15 font-medium" : index < stepIndex ? "text-foreground" : "text-muted-foreground")}>
          {index < stepIndex ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <span aria-hidden="true">{index + 1}</span>}{item.label}
        </li>)}
      </ol></nav>}

      <div className="mt-5 min-w-0">
        {building && <div hidden={step !== "source"}><GenerateWorldPanel projectId={projectId} onUse={useGenerated} /></div>}
        {step === "source" && !building && (
          <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}
            className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed bg-card p-6 text-center sm:p-12">
            <Upload aria-hidden="true" className="h-8 w-8 text-primary" />
            <h2 className="mt-3 font-display text-2xl">Choose a map image</h2>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">Drop your map here or choose a file. PNG, JPG, WebP or SVG, up to 25 MB.</p>
            <label htmlFor="atlas-map-upload" className="mt-5 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
              Choose image<input id="atlas-map-upload" type="file" accept={ALLOWED_IMAGE_TYPES.join(",")} className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </div>
        )}

        {step === "details" && (
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="self-start overflow-hidden rounded-xl border bg-canvas lg:sticky lg:top-20">{imgUrl && <img src={imgUrl} alt="Map preview" className="max-h-[55vh] w-full object-contain" />}{dims && <p className="border-t bg-card px-3 py-2 text-xs text-muted-foreground">{dims.w.toLocaleString()} × {dims.h.toLocaleString()} pixels{gen?.spanKm ? ` · ${gen.spanKm.toLocaleString()} km across` : ""}</p>}</div>
            <div className="space-y-4">
              {namedWorld ? <div className="rounded-lg border bg-muted/20 p-3"><p className="text-xs text-muted-foreground">World from your reviewed draft</p><p className="mt-1 font-medium">{lore.find(entry => entry.id === namedWorld.worldEntryId)?.name ?? name}</p></div> : <div className="space-y-1.5"><Label htmlFor="identify-lore-world">World from lore</Label><Select value={lore.find((e) => e.id === loreId)?.type === "world" ? loreId ?? "none" : "none"} onValueChange={(id) => { if (id === "none") { setLoreId(null); setCreateLore(true); } else useExistingLore(id); }}><SelectTrigger id="identify-lore-world" aria-label="World from lore"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Choose a world or create a new one</SelectItem>{lore.filter((e) => e.type === "world").map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>}
              {editId && <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary"><Upload className="h-4 w-4" />Replace image (overlays are kept)<input type="file" hidden accept={ALLOWED_IMAGE_TYPES.join(",")} onChange={(e) => pick(e.target.files?.[0])} /></label>}
              <div className="space-y-1.5"><Label htmlFor="atlas-map-name">Map name</Label><Input id="atlas-map-name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" /></div>
              <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="atlas-map-scale">Map scale</Label>
                <Select disabled={!!namedWorld} value={scale} onValueChange={setScale}><SelectTrigger id="atlas-map-scale" className="h-11"><SelectValue /></SelectTrigger><SelectContent>{MAP_SCALES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label htmlFor="atlas-map-realm">World / plane</Label>
                {realms.length ? (
                  <Select disabled={!!namedWorld} value={realmId || "none"} onValueChange={(v) => setRealmId(v === "none" ? "" : v)}><SelectTrigger id="atlas-map-realm" className="h-11"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Unassigned</SelectItem>{realms.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select>
                ) : <Input id="atlas-map-realm" placeholder="Name a world, e.g. Asterra" value={newRealm} onChange={(e) => setNewRealm(e.target.value)} className="h-11" />}
              </div>
              </div>
              <div className="space-y-1.5"><Label htmlFor="atlas-map-parent">Inside another map?</Label>
                <Select disabled={!!namedWorld} value={parentId} onValueChange={setParentId}><SelectTrigger id="atlas-map-parent" className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">None — this is a top-level map</SelectItem>{maps.filter((m) => !blocked.has(m.id)).map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label htmlFor="atlas-map-description">Description <span className="text-muted-foreground">(optional)</span></Label><Textarea id="atlas-map-description" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
              <section className="space-y-3 rounded-lg border bg-card p-3" aria-label="Map lore link">
                <div><h2 className="text-sm font-medium">Link to lore</h2><p className="mt-1 text-xs text-muted-foreground">Keep this map connected to the place it shows.</p></div>
                {loreId ? <div className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 break-words">{lore.find(entry => entry.id === loreId)?.name ?? name}</span>{!namedWorld && <Button type="button" size="sm" variant="ghost" aria-label="Remove map lore link" onClick={() => setLoreId(null)}><X aria-hidden="true" className="h-4 w-4" />Remove</Button>}</div> : <>
                  <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={createLore} onChange={(e) => setCreateLore(e.target.checked)} /><span>Create a lore entry called “{name.trim() || "your map name"}”</span></label>
                  <details><summary className="cursor-pointer text-sm text-muted-foreground">Link an existing place instead</summary><div className="mt-2"><EntryPicker entries={lore} onPick={entry => setLoreId(entry.id)} /></div></details>
                </>}
              </section>
            </div>
          </div>
        )}

        {step === "position" && parent && (
          <PositionStep parent={parent} rect={rect} setRect={setRect} />
        )}
        {step === "align" && parent && imgUrl && dims && (
          <CalibrateStep parent={parent} childUrl={imgUrl} dims={dims} anchors={anchors} setAnchors={setAnchors} fit={fit} />
        )}

        {step === "review" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="self-start overflow-hidden rounded-xl border bg-canvas">{imgUrl && <img src={imgUrl} alt="Map ready to save" className="max-h-[60vh] w-full object-contain" />}</div>
            <div className="space-y-3 rounded-xl border bg-card p-4 text-sm">
            <h2 className="break-words font-display text-2xl">{name}</h2>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2"><dt className="text-muted-foreground">Scale</dt><dd>{MAP_SCALES.find((s) => s.key === scale)?.label}</dd><dt className="text-muted-foreground">World / plane</dt><dd className="break-words">{realms.find(realm => realm.id === realmId)?.name ?? (newRealm.trim() || "Unassigned")}</dd><dt className="text-muted-foreground">Position</dt><dd>{parent ? <>Inside <b>{parent.name}</b> · <Badge variant="outline">{fit.status}</Badge></> : "Top-level map"}</dd></dl>
            {gen?.worldPlan && <p>Includes planned elevation and climate settings.</p>}
            {namedWorld&&<p className="rounded border p-2 text-xs text-muted-foreground">The original reviewed world identity is locked. The final import checks current lore and every required overlay layer, preserves all accepted coastlines, and reports unplaced geographic records before saving.</p>}
            {gen?.worldPlan?.generationOverlays?.namedWater&&<p>{gen.worldPlan.generationOverlays.namedWater.items.filter(i=>i.shapes.length).length} reviewed water identities will link to the accepted physical rivers and lakes.</p>}
             {gen?.worldPlan?.generationOverlays?.namedRoutes&&<p>{gen.worldPlan.generationOverlays.namedRoutes.items.filter(r=>r.geometry).length} reviewed routes will import with their linked stops and travel geometry.</p>}
             {gen?.worldPlan?.generationOverlays?.namedSites&&<p>{gen.worldPlan.generationOverlays.namedSites.items.filter(s=>s.point).length} reviewed named sites will import as linked map markers. Unresolved sites remain in lore.</p>}
             {!!gen?.worldPlan?.generationOverlays?.lorePlacements?.items.length&&<p>{gen.worldPlan.generationOverlays.lorePlacements.items.length} linked lore placements with historical validity will be imported. Their selected world calendar must match this map.</p>}
            <p>{loreId ? `Linked to ${lore.find((e) => e.id === loreId)?.name ?? name}` : createLore ? "A new lore entry will be created" : "No lore link"}</p>
            <p className="border-t pt-3 text-xs text-muted-foreground">{scale==="world"&&!editId ? <>After saving, open <strong>Borders</strong> to divide continents into countries and states. Use <strong>Place lore</strong> to drag locations from your library onto the map.</> : "After saving, open the map to add markers, routes and labels or explore the globe."}</p>
            </div>
          </div>
        )}
      </div>

      {step !== "source" && (
        <div className="sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-2 border-t bg-background/95 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          {stepIndex > 0 && <Button type="button" variant="ghost" disabled={busy} onClick={back}><ArrowLeft aria-hidden="true" className="mr-1 h-4 w-4" />{step === "details" ? building ? "Back to builder" : "Change image" : "Back"}</Button>}
          <div className="flex-1" />
          {step !== "review" ? <Button type="button" onClick={next} disabled={busy || step === "details" && !name.trim()}>{step === "align" && !anchors.length ? "Continue without landmarks" : adjacentAtlasImportStep(steps, step, 1) === "review" ? "Review map" : "Continue"}</Button>
            : <Button type="button" onClick={() => void finish(false)} disabled={busy || !name.trim()}>{busy ? "Saving…" : editId ? "Save changes" : "Save to Atlas"}</Button>}
        </div>
      )}
    </div>
  );
}

function PositionStep({ parent, rect, setRect }: { parent: MapRow; rect: Rect | null; setRect: (r: Rect | null) => void }) {
  const { data: url } = useSignedUrl(parent.image_path);
  const [first, setFirst] = useState<Pt | null>(null);
  const W = parent.width ?? 1000, H = parent.height ?? 700;
  return (
    <div>
      <p className="text-sm text-muted-foreground">Tap two opposite corners on <b>{parent.name}</b> to mark the area this map covers. Drag to pan, pinch or scroll to zoom.</p>
      <div className="mt-3 h-[55vh] overflow-hidden rounded-xl border">
        <MapViewport imageUrl={url} W={W} H={H} cursor="crosshair"
          onTap={(p) => { if (!first) { setFirst(p); setRect(null); } else { setRect({ x0: first[0], y0: first[1], x1: p[0], y1: p[1] }); setFirst(null); } }}
          overlay={<>
            {rect && <rect x={Math.min(rect.x0, rect.x1) * W} y={Math.min(rect.y0, rect.y1) * H} width={Math.abs(rect.x1 - rect.x0) * W} height={Math.abs(rect.y1 - rect.y0) * H} className="fill-primary/20 stroke-primary" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="6 4" />}
            {first && <Dot x={first[0] * W} y={first[1] * H} n={1} active />}
          </>} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{rect ? "Area set — tap again to redraw." : first ? "Now tap the opposite corner." : "No area yet. You can skip this and the map stays uncalibrated."}</p>
    </div>
  );
}

function CalibrateStep({ parent, childUrl, dims, anchors, setAnchors, fit }: { parent: MapRow; childUrl: string; dims: { w: number; h: number }; anchors: Anchor[]; setAnchors: (a: Anchor[]) => void; fit: ReturnType<typeof fitTransform> }) {
  const { data: purl } = useSignedUrl(parent.image_path);
  const [pending, setPending] = useState<Pt | null>(null);
  const PW = parent.width ?? 1000, PH = parent.height ?? 700;
  const m = fit.matrix;
  return (
    <div>
      <p className="text-sm text-muted-foreground">Optional: match landmarks. Tap a point on <b>your map</b>, then the same place on <b>{parent.name}</b>. Three or more consistent pairs give a calibrated fit.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="outline">{fit.status}</Badge>{fit.error !== null && anchors.length > 2 && <span className="text-xs text-muted-foreground">error {(fit.error * 100).toFixed(2)}%</span>}
        <span className="text-xs text-muted-foreground">{anchors.length} landmark{anchors.length === 1 ? "" : "s"}</span>
        {anchors.length > 0 && <Button size="sm" variant="ghost" onClick={() => setAnchors(anchors.slice(0, -1))}><Undo2 className="mr-1 h-3.5 w-3.5" />Undo</Button>}
        {pending && <span className="text-xs text-primary">Now tap the matching point on {parent.name}</span>}
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className={cn("h-[40vh] overflow-hidden rounded-xl border", !pending && "ring-1 ring-primary")}>
          <MapViewport imageUrl={childUrl} W={dims.w} H={dims.h} cursor="crosshair" onTap={(p) => setPending(p)}
            overlay={<>{anchors.map((a, i) => <Dot key={i} x={a.child[0] * dims.w} y={a.child[1] * dims.h} n={i + 1} />)}{pending && <Dot x={pending[0] * dims.w} y={pending[1] * dims.h} n={anchors.length + 1} active />}</>} />
        </div>
        <div className={cn("h-[40vh] overflow-hidden rounded-xl border", pending && "ring-1 ring-primary")}>
          <MapViewport imageUrl={purl} W={PW} H={PH} cursor="crosshair" onTap={(p) => { if (pending) { setAnchors([...anchors, { child: pending, parent: p }]); setPending(null); } }}
            overlay={<>
              {m && <image href={childUrl} width={dims.w} height={dims.h} opacity={0.55} transform={`matrix(${(PW * m[0]) / dims.w} ${(PH * m[3]) / dims.w} ${(PW * m[1]) / dims.h} ${(PH * m[4]) / dims.h} ${PW * m[2]} ${PH * m[5]})`} />}
              {anchors.map((a, i) => <Dot key={i} x={a.parent[0] * PW} y={a.parent[1] * PH} n={i + 1} />)}
            </>} />
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">The faded overlay on the right previews how your map sits inside {parent.name}.</p>
    </div>
  );
}

function Dot({ x, y, n, active }: { x: number; y: number; n: number; active?: boolean }) {
  const { k } = useViewport();
  return <g transform={`translate(${x} ${y}) scale(${1 / k})`}><circle r={11} className={active ? "fill-ember" : "fill-primary"} stroke="white" strokeWidth={2} /><text textAnchor="middle" dy={4} fontSize={11} fontWeight={700} className="fill-primary-foreground">{n}</text></g>;
}
