import {readResolvedAtlasLore} from "@/lib/ek/geographic-realm-data";
import {readNamedCatalog} from "@/lib/ek/atlas-named-geography-data";
import {readNamedWaterCatalogue} from "@/lib/ek/atlas-named-water-data";
import {validateNamedWaterLore,assertNoDuplicateWaterBindings,applyReviewedWaterNames} from "@/lib/ek/atlas-named-water";
import {readNamedSiteCatalogue} from "@/lib/ek/atlas-named-sites-data";
import {readNamedRouteCatalogue} from "@/lib/ek/atlas-named-routes-data";
import {validateNamedRouteLore,assertNoDuplicateRouteBindings} from "@/lib/ek/atlas-named-routes";
import {validateNamedSiteLore,assertNoDuplicateSiteBindings} from "@/lib/ek/atlas-named-sites";
import {validateNamedExport} from "@/lib/ek/atlas-named-geography";
import {loreOverlayDefinitions,loreOverlayKinds,validateLorePlacements,bindableLore,type BindableLore} from "@/lib/ek/atlas-lore-bindings";
import {acceptedPhysicalBasis} from "@/lib/ek/atlas-layer-model";
import { cleanLatitudes, climatePath } from "@/lib/ek/climate";
import { elevationPath } from "@/lib/ek/elevation";
import { worldPlanPath, type WorldPlan } from "@/lib/ek/world-plan";
import type { ProposedRegion } from "@/lib/ek/world-regions";
import { mapIdentityFromLore } from "@/lib/ek/map-lore";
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
  validateSearch: (s: Record<string, unknown>): { mapId?: string; parent?: string; create?: boolean } => ({ ...(s.create === true || s.create === "true" ? { create: true } : {}), ...(typeof s.mapId === "string" ? { mapId: s.mapId } : {}), ...(typeof s.parent === "string" ? { parent: s.parent } : {}) }),
  head: () => ({ meta: [{"title": "Import a map — Forge & Ink"}, {"name": "description", "content": "Create or import a world map and connect it to your atlas."}, {"property": "og:title", "content": "Import a map — Forge & Ink"}, {"property": "og:description", "content": "Create or import a world map and connect it to your atlas."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: ImportWizard,
});

const STEPS = ["Import", "Identify", "Position", "Calibrate", "Add lore", "Finish"];
const scaleToType: Record<string, string> = { world: "world", continent: "continent", kingdom: "kingdom", region: "region", province: "region", settlement: "settlement", district: "landmark", building: "landmark", other: "landmark" };

function ImportWizard() {
  const { projectId } = Route.useParams();
  const { mapId: editId, parent: parentParam, create } = Route.useSearch();
  const { data: maps = [] } = useMaps(projectId);
  const { data: realms = [] } = useRealms(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const editing = maps.find((m) => m.id === editId);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [step, setStep] = useState(editId ? 2 : 0);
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
  const loaded = useRef(false);

  const { data: editUrl } = useSignedUrl(editing?.image_path);
  useEffect(() => {
    if (!editing || loaded.current) return; loaded.current = true;
    setName(editing.name); setDesc(editing.description ?? ""); setScale(editing.scale); setRealmId(editing.realm_id ?? "");
    setParentId(editing.parent_map_id ?? "none"); setLoreId(editing.lore_entry_id); setCreateLore(!editing.lore_entry_id);
    if (editing.width && editing.height) setDims({ w: editing.width, h: editing.height });
    if (!editing.image_path) setStep(0);
    const cov = coverageOf(editing); if (cov) setRect(bbox(cov));
    supabase.from("map_anchors").select("*").eq("map_id", editing.id).then(({ data }) => setAnchors((data ?? []).map((a) => ({ child: [a.child_x, a.child_y], parent: [a.parent_x, a.parent_y] }))));
  }, [editing]);
  useEffect(() => { if (!realmId && realms[0] && !editId) setRealmId(realms[0].id); }, [realms, realmId, editId]);
  useEffect(() => { const p = maps.find((m) => m.id === parentParam); if (p && !editId) { setRealmId(p.realm_id ?? ""); } }, [maps, parentParam, editId]);

  const parent = maps.find((m) => m.id === parentId);
  const imgUrl = preview ?? editUrl ?? null;
  const fit = useMemo(() => fitTransform({ anchors, coverage: rect, childSize: dims ?? undefined, parentSize: parent?.width ? { w: parent.width, h: parent.height! } : undefined }), [anchors, rect, dims, parent]);
  const blocked = editId ? descendants(maps, editId) : new Set<string>();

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
      if(linkedRealm){setRealmId(linkedRealm);setScale("world");setParentId("none");const existing=lore.find(e=>e.id===meta?.loreEntryId&&e.type==="world"&&bindableLore(e,linkedRealm));if(!existing){setLoreId(null);setCreateLore(false);}}
      if (!editId || !editing?.image_path) setStep(1);
    } catch (e) { toast.error((e as Error).message); }
  }

  async function finish(quick = false) {
    if (!name.trim()) return toast.error("Give the map a name.");
    setBusy(true);
    try {
      let realm = realmId || null;
      const placements=gen?.worldPlan?.generationOverlays?.lorePlacements,named=gen?.worldPlan?.generationOverlays?.namedGeography,sites=gen?.worldPlan?.generationOverlays?.namedSites,routes=gen?.worldPlan?.generationOverlays?.namedRoutes,water=gen?.worldPlan?.generationOverlays?.namedWater;
      if(named){const plan=gen?.worldPlan;if(!plan?.landmasses?.length||!plan.polarSettings||realm!==named.realmId||parentId!=="none"||scale!=="world"||loreId&&loreId!==named.worldEntryId)throw Error("Import named geography as a top-level map in its reviewed world.");const coast={version:1 as const,rings:plan.landmasses,poles:plan.polarSettings};validateNamedExport(named,coast,await readNamedCatalog(supabase,projectId,named.worldEntryId,coast));}
      if(sites){if(!named||!gen?.worldPlan||!sites.approved||realm!==sites.realmId)throw Error("Review and approve the named site catalogue in its selected world.");const {targets}=await readNamedSiteCatalogue(supabase,projectId,named);validateNamedSiteLore(sites,named,gen.worldPlan,targets);assertNoDuplicateSiteBindings(sites,placements);}
      if(routes){if(!named||!sites?.approved||!routes.approved||!gen?.worldPlan||realm!==routes.realmId)throw Error("Approve named routes and their underlying site catalogue in this world.");const {targets}=await readNamedRouteCatalogue(supabase,projectId,named,sites,gen.worldPlan);validateNamedRouteLore(routes,named,gen.worldPlan,targets);assertNoDuplicateRouteBindings(routes,placements);}
      if(water){if(!named||!gen?.worldPlan||!water.approved||realm!==water.realmId)throw Error("Approve named water identities in the reviewed world.");const {targets}=await readNamedWaterCatalogue(supabase,projectId,named);validateNamedWaterLore(water,named.realmId,gen.worldPlan,targets);assertNoDuplicateWaterBindings(water,sites,placements);}
      let placementEntries:BindableLore[]=[];
      if(placements?.items.length){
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
      let missingTerrain: string[] = [],namedSiteFailures=0;
      if (file) {
        let imagePath: string;
        try { imagePath = (await uploadMapImage(projectId, id, file)).path; }
        catch (e) { if (!editId) await supabase.from("maps").delete().eq("id", id); throw e; }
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
          const results = await Promise.allSettled(writes.map(async ({ path, key, value }) => {
            const saved = await supabase.storage.from("project-files").upload(path, new Blob([JSON.stringify(value)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
            if (saved.error) throw saved.error;
            qc.setQueryData([key, path], value);
          }));
          missingTerrain = writes.filter((_, index) => results[index].status === "rejected").map(({ label }) => label);
        }
        if (gen?.worldPlan && gen.regions?.length && !editId && !missingTerrain.includes("world plan")) {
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
        if(gen?.worldPlan?.generationOverlays?.development?.length&&!editId&&!missingTerrain.includes("world plan")){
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
        if(named&&!editId&&!missingTerrain.includes("world plan")){
          const defs=[{kind:"continent",category:"landmass",name:"Lore continents",color:"#a08c5b"},{kind:"unclassified",category:"natural",name:"Lore named regions",color:"#73956b"},{kind:"region",category:"natural",name:"Lore principal regions",color:"#73956b"},{kind:"landform",category:"natural",name:"Lore landforms",color:"#99734c"},{kind:"coast",category:"natural",name:"Lore coastal features",color:"#bfa273"},{kind:"hydrology",category:"natural",name:"Lore river basins",color:"#427c9c"},{kind:"corridor",category:"infrastructure",name:"Lore transport corridors",color:"#b07a3c"},{kind:"frontier",category:"influence",name:"Lore frontier areas",color:"#bd9552"},{kind:"ocean",category:"natural",name:"Lore ocean basins",color:"#285fa0"},{kind:"marine",category:"natural",name:"Lore seas & straits",color:"#368db9"},{kind:"subsurface",category:"natural",name:"Lore subsurface regions",color:"#9270ba"},{kind:"state",category:"political",name:"Lore sovereign states",color:"#c0504d"},{kind:"political",category:"political",name:"Lore political jurisdictions",color:"#a65c65"},{kind:"administrative",category:"political",name:"Lore administrative territories",color:"#d58d55"},{kind:"disputed",category:"influence",name:"Lore disputed claims",color:"#a0566f"},{kind:"historical",category:"influence",name:"Lore historical borders",color:"#8b8480"}] as const;
          let failedCount=0;
          for(const def of defs){
            const items=def.kind==="continent"?named.continents:named.areas.filter(a=>(a.layer??(a.kind==="land"?"unclassified":a.kind))===def.kind);if(!items.length)continue;
            const existing=await supabase.from("overlay_layers").select("id,locked").eq("project_id",projectId).eq("category",def.category).eq("name",def.name).limit(1).maybeSingle();
            let layer=existing.data,failed=!!existing.error;
            if(!layer&&!failed){const created=await supabase.from("overlay_layers").insert({project_id:projectId,name:def.name,category:def.category,color:def.color}).select("id,locked").single();layer=created.data;failed=!!created.error;}
            if(layer&&!layer.locked&&!failed){
              const rows=items.map((a,i)=>({project_id:projectId,map_id:id!,layer_id:layer!.id,lore_entry_id:a.entryId,kind:"area",geometry:a.geometry as never,label:null,note:"Reviewed named area; "+def.name+"; existing lore relationship retained.",style:{fill:def.kind==="continent" ? .04 : .12,border:["subsurface","disputed","frontier","historical","corridor"].includes(def.kind)?"dashed":"solid"} as never,sort:i}));
              const written=await supabase.from("map_features").insert(rows);failed=!!written.error;
            }else failed=true;
            if(failed)failedCount+=items.length;
          }
          if(failedCount)toast.warning(failedCount+" named geography placements could not be imported. Check locked layers; the saved draft retains them.");
          qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});qc.invalidateQueries({predicate:q=>q.queryKey[0]==="entryFeatures"});
        }
        if(water?.approved&&gen?.worldPlan&&!editId&&!missingTerrain.includes("world plan")){
          const defs=[{kind:"lake",name:"Lore named lakes",color:"#368db9",shape:"area"},{kind:"river",name:"Lore named rivers",color:"#368db9",shape:"line"}] as const;
          let failures=0;
          for(const def of defs){
            const items=water.items.filter(i=>i.kind===def.kind&&i.shapes.length);if(!items.length)continue;
            const existing=await supabase.from("overlay_layers").select("id,locked").eq("project_id",projectId).eq("category","natural").eq("name",def.name).limit(1).maybeSingle();
            let layer=existing.data,failed=!!existing.error;
            if(!layer&&!failed){const created=await supabase.from("overlay_layers").insert({project_id:projectId,name:def.name,category:"natural",color:def.color}).select("id,locked").single();layer=created.data;failed=!!created.error;}
            const shapes=def.kind==="lake"?gen.worldPlan.lakes:gen.worldPlan.rivers;
            const rows=items.flatMap(i=>i.shapes.map(s=>({project_id:projectId,map_id:id!,layer_id:layer?.id??null,lore_entry_id:i.entryId,kind:def.shape,geometry:shapes[s.index].pts as never,label:null,note:"Reviewed identity of an accepted physical water shape. "+i.reason,valid_from:i.from,valid_to:i.to,style:(def.kind==="lake"?{fill:.12}:{color:def.color,width:1.5}) as never}))).map((r,sort)=>({...r,sort}));
            if(!layer||layer.locked||failed){failures+=rows.length;continue;}
            for(let offset=0;offset<rows.length;offset+=40){const batch=rows.slice(offset,offset+40),saved=await supabase.from("map_features").insert(batch);if(saved.error)failures+=batch.length;}
          }
          if(failures)toast.warning(failures+" named water links could not be imported. Check locked layers; the reviewed revision retains their identities.");
          qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});qc.invalidateQueries({predicate:q=>q.queryKey[0]==="entryFeatures"});
        }
        if(sites?.approved&&!editId&&!missingTerrain.includes("world plan")){
          const defs=[{key:"surface:settlement",name:"Lore named settlements",color:"#d4a24c"},{key:"surface:landmark",name:"Lore named landmarks",color:"#8c9c6c"},{key:"subsurface",name:"Lore underground sites",color:"#9270ba"}] as const;
          let failedCount=0;
          for(const def of defs){
            const items=sites.items.filter(s=>s.point&&(s.environment==="subsurface"?"subsurface":s.environment+":"+s.type)===def.key);if(!items.length)continue;
            const existing=await supabase.from("overlay_layers").select("id,locked").eq("project_id",projectId).eq("category","settlements").eq("name",def.name).limit(1).maybeSingle();
            let layer=existing.data,failed=!!existing.error;
            if(!layer&&!failed){const created=await supabase.from("overlay_layers").insert({project_id:projectId,name:def.name,category:"settlements",color:def.color}).select("id,locked").single();layer=created.data;failed=!!created.error;}
            if(!layer||layer.locked||failed){failedCount+=items.length;continue;}
            for(let offset=0;offset<items.length;offset+=50){
              const batch=items.slice(offset,offset+50);
              const rows=batch.map((s,i)=>({project_id:projectId,map_id:id!,layer_id:layer!.id,lore_entry_id:s.entryId,kind:"marker",geometry:[s.point!] as never,label:null,note:s.reason,valid_from:s.from,valid_to:s.to,style:{} as never,sort:offset+i}));
              const result=await supabase.from("map_features").insert(rows);if(result.error)failedCount+=batch.length;
            }
          }
          namedSiteFailures=failedCount;
          if(failedCount)toast.warning(failedCount+" named sites could not be imported. Check locked layers; the reviewed guided revision retains their positions.");
          qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});qc.invalidateQueries({predicate:q=>q.queryKey[0]==="entryFeatures"});
        }
        if(routes?.approved&&!editId&&!missingTerrain.includes("world plan")){
          const defs=[{mode:"land",name:"Lore named roads",color:"#b08850",route:"road"},{mode:"sea",name:"Lore named sea routes",color:"#4a8fd1",route:"shipping"}] as const;
          let failedCount=0;
          if(namedSiteFailures)toast.warning("Named routes were not imported because some of their site markers could not be saved. The reviewed route proposals remain in the guided revision.");
          else for(const def of defs){
            const items=routes.items.filter(r=>r.geometry&&r.mode===def.mode);if(!items.length)continue;
            const existing=await supabase.from("overlay_layers").select("id,locked").eq("project_id",projectId).eq("category","infrastructure").eq("name",def.name).limit(1).maybeSingle();
            let layer=existing.data,failed=!!existing.error;
            if(!layer&&!failed){const created=await supabase.from("overlay_layers").insert({project_id:projectId,name:def.name,category:"infrastructure",color:def.color}).select("id,locked").single();layer=created.data;failed=!!created.error;}
            if(!layer||layer.locked||failed){failedCount+=items.length;continue;}
            for(let offset=0;offset<items.length;offset+=20){
              const batch=items.slice(offset,offset+20);
              const rows=batch.map((r,i)=>({project_id:projectId,map_id:id!,layer_id:layer!.id,lore_entry_id:r.entryId,kind:"line",geometry:r.geometry! as never,label:null,note:r.reason+" Approximate "+Math.round(r.km!)+" km; "+r.days!.toFixed(1)+" travel days by "+(r.mode==="sea"?"ship":"caravan")+".",valid_from:r.from,valid_to:r.to,style:{route:def.route,named_route_version:1,route_stop_ids:r.stopIds,route_stop_indices:r.stopIndices} as never,sort:offset+i}));
              const saved=await supabase.from("map_features").insert(rows);if(saved.error)failedCount+=batch.length;
            }
          }
          if(failedCount)toast.warning(failedCount+" named routes could not be imported. Check locked layers; the saved guided revision retains them.");
          qc.invalidateQueries({queryKey:qk.features(id)});qc.invalidateQueries({queryKey:qk.layers(projectId)});qc.invalidateQueries({predicate:q=>q.queryKey[0]==="entryFeatures"});
        }
        if(placements?.items.length&&!editId&&!missingTerrain.includes("world plan")){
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
        if (gen) await supabase.from("map_generations").insert({ project_id: projectId, map_id: id!, kind: "world", style_ref: gen.styleRef, brief: gen.brief });
      }
      if (pid && !quick) {
        await supabase.from("map_anchors").delete().eq("map_id", id!);
        if (anchors.length) await supabase.from("map_anchors").insert(anchors.map((a) => ({ project_id: projectId, map_id: id!, child_x: a.child[0], child_y: a.child[1], parent_x: a.parent[0], parent_y: a.parent[1] })));
      }
      qc.invalidateQueries({ queryKey: qk.maps(projectId) }); qc.invalidateQueries({ queryKey: qk.lore(projectId) }); qc.invalidateQueries({ queryKey: qk.rels(projectId) });
      if (missingTerrain.length) toast.warning(`Map saved. Could not save ${missingTerrain.join(", ")}. Open Terrain to recover what’s missing.`);
      else toast.success(gen?.worldPlan ? "Map and terrain saved" : gen ? "Artwork saved without proposed terrain" : editId ? "Map updated" : "Map imported");
      navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: id! }, search: { focus: undefined, ...(gen && !editId ? missingTerrain.length ? { terrain: true } : gen.worldPlan ? { seed: true } : {} : {}) } });
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  }

  const next = () => setStep((s) => (s === 1 && parentId === "none" ? 4 : s + 1));
  const back = () => setStep((s) => (s === 4 && parentId === "none" ? 1 : Math.max(0, s - 1)));

  return (
    <div className="mx-auto flex max-w-5xl flex-col px-5 py-6 md:px-10">
      {editId
        ? <Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: editId }} search={{ focus: undefined }} className="mb-3 inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Back to map</Link>
        : <Link to="/p/$projectId/atlas" params={{ projectId }} className="mb-3 inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Atlas</Link>}
      <p className="eyebrow">{editId ? "Map settings" : create ? "Create a map with Spark" : "Import a map"}</p>
      <ol className="-mx-5 mt-3 flex gap-1 overflow-x-auto px-5 text-xs">
        {STEPS.map((s, i) => <li key={s} className={cn("shrink-0 rounded-full border px-3 py-1", i === step ? "border-primary bg-primary/15" : i < step ? "text-foreground" : "text-muted-foreground")}>{i < step && <Check className="mr-1 inline h-3 w-3" />}{s}</li>)}
      </ol>

      <div className="mt-6">
        {step === 0 && !editId && create && (
          <div className="mb-6"><GenerateWorldPanel projectId={projectId} onUse={useGenerated} /></div>
        )}
        {step === 0 && (
          <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed p-12 text-center hover:border-primary/60">
            <Upload className="h-7 w-7 text-primary" />
            <span className="mt-3 font-display text-2xl">Drop a map image</span>
            <span className="mt-1 text-sm text-muted-foreground">PNG, JPG, WebP or SVG · up to 25 MB · your artwork stays untouched</span>
            <input type="file" accept={ALLOWED_IMAGE_TYPES.join(",")} hidden onChange={(e) => { pick(e.target.files?.[0]); }} />
          </label>
        )}
        {step === 0 && !editId && !create && (
          <div className="mt-6"><p className="eyebrow mb-3">Or</p>
            <GenerateWorldPanel projectId={projectId} onUse={useGenerated} /></div>
        )}

        {step === 1 && (
          <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
            <div className="overflow-hidden rounded-xl border bg-canvas">{imgUrl && <img src={imgUrl} alt="Map preview" className="max-h-[50vh] w-full object-contain" />}</div>
            <div className="space-y-4">
              <div className="space-y-1.5"><Label htmlFor="identify-lore-world">World from lore</Label><Select value={lore.find((e) => e.id === loreId)?.type === "world" ? loreId ?? "none" : "none"} onValueChange={(id) => { if (id === "none") { setLoreId(null); setCreateLore(true); } else useExistingLore(id); }}><SelectTrigger id="identify-lore-world" aria-label="World from lore"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">New world / no existing world</SelectItem>{lore.filter((e) => e.type === "world").map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>
              {editId && <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary"><Upload className="h-4 w-4" />Replace image (overlays are kept)<input type="file" hidden accept={ALLOWED_IMAGE_TYPES.join(",")} onChange={(e) => pick(e.target.files?.[0])} /></label>}
              <div className="space-y-1.5"><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" /></div>
              <div className="space-y-1.5"><Label>Scale</Label>
                <Select value={scale} onValueChange={setScale}><SelectTrigger className="h-11"><SelectValue /></SelectTrigger><SelectContent>{MAP_SCALES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label>World / plane</Label>
                {realms.length ? (
                  <Select value={realmId || "none"} onValueChange={(v) => setRealmId(v === "none" ? "" : v)}><SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Unassigned</SelectItem>{realms.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select>
                ) : <Input placeholder="Name a world, e.g. Asterra" value={newRealm} onChange={(e) => setNewRealm(e.target.value)} className="h-11" />}
              </div>
              <div className="space-y-1.5"><Label>Inside which map?</Label>
                <Select value={parentId} onValueChange={setParentId}><SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">None — this is a top-level map</SelectItem>{maps.filter((m) => !blocked.has(m.id)).map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label>Description <span className="text-muted-foreground">(optional)</span></Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
            </div>
          </div>
        )}

        {step === 2 && parent && (
          <PositionStep parent={parent} rect={rect} setRect={setRect} />
        )}
        {step === 2 && !parent && <p className="text-sm text-muted-foreground">This is a top-level map, so it doesn't need positioning. Continue.</p>}

        {step === 3 && parent && imgUrl && dims && (
          <CalibrateStep parent={parent} childUrl={imgUrl} dims={dims} anchors={anchors} setAnchors={setAnchors} fit={fit} />
        )}

        {step === 4 && (
          <div className="max-w-lg space-y-4">
            <p className="text-sm text-muted-foreground">Which place does this map show? Linking it means the place has one identity across every map.</p>
            {loreId ? (
              <div className="flex items-center justify-between rounded-lg border bg-card p-3"><span>{lore.find((e) => e.id === loreId)?.name}</span><Button size="sm" variant="ghost" onClick={() => setLoreId(null)}><X className="h-4 w-4" /></Button></div>
            ) : (
              <>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={createLore} onChange={(e) => setCreateLore(e.target.checked)} />Create a new lore entry called “{name}”</label>
                <p className="text-sm text-muted-foreground">…or link an existing entry:</p>
                <EntryPicker entries={lore} onPick={(e) => setLoreId(e.id)} />
              </>
            )}
          </div>
        )}

        {step === 5 && (
          <div className="max-w-lg space-y-2 text-sm">
            <p><b>{name}</b> · {MAP_SCALES.find((s) => s.key === scale)?.label}</p>
            <div>{parent ? <>Inside <b>{parent.name}</b> · <Badge variant="outline">{fit.status}</Badge></> : "Top-level map"}</div>
            {gen?.worldPlan && <p>Includes planned elevation and climate settings.</p>}
            {gen?.worldPlan?.generationOverlays?.namedWater&&<p>{gen.worldPlan.generationOverlays.namedWater.items.filter(i=>i.shapes.length).length} reviewed water identities will link to the accepted physical rivers and lakes.</p>}
             {gen?.worldPlan?.generationOverlays?.namedRoutes&&<p>{gen.worldPlan.generationOverlays.namedRoutes.items.filter(r=>r.geometry).length} reviewed routes will import with their linked stops and travel geometry.</p>}
             {gen?.worldPlan?.generationOverlays?.namedSites&&<p>{gen.worldPlan.generationOverlays.namedSites.items.filter(s=>s.point).length} reviewed named sites will import as linked map markers. Unresolved sites remain in lore.</p>}
             {!!gen?.worldPlan?.generationOverlays?.lorePlacements?.items.length&&<p>{gen.worldPlan.generationOverlays.lorePlacements.items.length} linked lore placements with historical validity will be imported. Their selected world calendar must match this map.</p>}
            <p>{loreId ? `Linked to ${lore.find((e) => e.id === loreId)?.name}` : createLore ? "A new lore entry will be created" : "No lore link"}</p>
          </div>
        )}
      </div>

      {step > 0 && (
        <div className="sticky bottom-0 mt-8 flex flex-wrap items-center gap-2 border-t bg-background py-3">
          {step > (editId ? 1 : 0) && <Button variant="ghost" onClick={back}>Back</Button>}
          {step === 1 && editId == null && <Button variant="outline" disabled={busy} onClick={() => finish(true)}>Quick finish</Button>}
          <div className="flex-1" />
          {step < 5 ? <Button onClick={next} disabled={step === 1 && !name.trim()}>{step === 3 && !anchors.length ? "Skip" : "Continue"}</Button>
            : <Button onClick={() => finish(false)} disabled={busy}>{busy ? "Saving…" : editId ? "Save map" : "Finish import"}</Button>}
        </div>
      )}
      {editId && step === 2 && <button onClick={() => setStep(1)} className="mt-2 self-start text-xs text-muted-foreground underline">Edit name, scale or parent</button>}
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
