import {marineZoneMasks} from "@/lib/ek/atlas-brush-presets";
import {useBlueprint,readBlueprint,saveBlueprint,blueprintKey} from "@/lib/ek/atlas-blueprint-store";
import {blueprintPrompt,projectZones,resolveZone,zoneGuideRings,zoneSignature,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
import {protectZoneArtwork} from "@/lib/ek/atlas-zone-artwork";
import {PhysicalContributionReview} from "./PhysicalContributionReview";
import {childSyncStatus,pendingDescendantUpdates,childCoversOutline} from "@/lib/ek/atlas-render-hierarchy";
import {RenderModelPicker} from "./RenderModelPicker";
import {renderModels, renderRequestSize, DEFAULT_RENDER_QUALITY, type RenderQuality} from "@/lib/ek/atlas-render-model";
import {ATLAS_FINAL_GPT} from "@/lib/ek/atlas-final-artwork";
import {useState,useEffect} from "react";
import {applySandyCoast,hasSandyCoast} from "@/lib/ek/atlas-shoreline";
import {blendParchment} from "@/lib/ek/atlas-parchment-wash";
import {OceanRepair} from "./OceanRepair";
import {preserveDetailOcean,refreshOceanReference,worldOceanReference} from "@/lib/ek/atlas-detail-ocean";
import {AtlasReconciliation} from "./AtlasReconciliation";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {qk,useLoreIndex,useMaps,useFeatures,useLayers,featuresQuery,layersQuery} from "@/lib/ek/api";
import {isBlankWorld} from "@/lib/ek/atlas-blank";
import {readDrawing} from "@/lib/ek/atlas-drawing-store";
import {landDigest} from "@/lib/ek/atlas-drawing";
import {DRAW_LAND_FILL} from "@/lib/ek/ai/atlas-draw-palette";
import {worldMasks,worldMaskCoast} from "@/lib/ek/atlas-world-masks";
import {activeVisual,displayArtworkPath,visualHistory,MAX_VISUAL_REVISIONS} from "@/lib/ek/atlas-visual-revisions";
import {saveVisualArtwork,restoreVisualArtwork} from "@/lib/ek/atlas-visual-storage";
import {loadDetailPhysical} from "@/lib/ek/atlas-detail-files";
import {spanOf} from "@/lib/ek/distance";
import {TerrainPaintPreview,useTerrainPaint} from "./TerrainPaintPreview";
import {FULL_FRAME} from "@/lib/ek/atlas-world-paint";
import {kmPerPixel,scaleWidthKm} from "@/lib/ek/atlas-map-scale";
import {isCanonical} from "@/lib/ek/canon-status";
import {DEFAULT_STYLE_REF} from "@/lib/ek/map-styles";
import {mapCoinActions} from "@/lib/ek/coins";
import {SparkButton} from "@/components/ek/SparkButton";
import {toast} from "sonner";
import {useSignedUrl,type MapRow} from "@/lib/ek/api";
import {validMapTransform} from "@/lib/ek/atlas-integrity";
import {coverageFromAffine,invertAffine,type Affine} from "@/lib/ek/geometry";
import {loadImage,cropRegion,generateMap,reviewDetailArtwork} from "@/lib/ek/ai/map-gen-client";
import {edgeToneCorrection,childEdgeAlpha} from "@/lib/ek/atlas-parent-blend";
import {Button} from "@/components/ui/button";
import {Slider} from "@/components/ui/slider";
async function previewBlend(parentUrl:string,childUrl:string,tf:Affine){
 const [parent,child]=await Promise.all([loadImage(parentUrl),loadImage(childUrl)]);
 const w=parent.naturalWidth,h=parent.naturalHeight;
 if(Math.max(w,h)>8192||w*h>16777216)throw Error("This parent resolution is too large for safe browser blending. Use a smaller parent render.");
 const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
 const g=canvas.getContext("2d");if(!g)throw Error("Canvas unavailable.");g.drawImage(parent,0,0,w,h);
 const original=canvas.toDataURL("image/jpeg",.94);
 const small=document.createElement("canvas");small.width=128;small.height=128;const s=small.getContext("2d",{willReadFrequently:true})!;
 const inv=invertAffine(tf)!;
 s.setTransform(inv[0]*128/w,inv[3]*128/w,inv[1]*128/h,inv[4]*128/h,inv[2]*128,inv[5]*128);s.drawImage(canvas,0,0);
 const base=s.getImageData(0,0,128,128).data;s.setTransform(1,0,0,1,0,0);s.clearRect(0,0,128,128);s.drawImage(child,0,0,128,128);
 const tone=edgeToneCorrection(base,s.getImageData(0,0,128,128).data,128,128);
 const patch=document.createElement("canvas"),ps=Math.min(1,1536/Math.max(child.naturalWidth,child.naturalHeight));patch.width=Math.max(2,Math.round(child.naturalWidth*ps));patch.height=Math.max(2,Math.round(child.naturalHeight*ps));
 const pg=patch.getContext("2d",{willReadFrequently:true})!;pg.drawImage(child,0,0,patch.width,patch.height);
 const px=pg.getImageData(0,0,patch.width,patch.height);
 for(let y=0;y<patch.height;y++)for(let x=0;x<patch.width;x++){
  const i=(y*patch.width+x)*4,u=x/(patch.width-1),v=y/(patch.height-1);
  const blend=childEdgeAlpha(u,v,.14);
  for(let c=0;c<3;c++)px.data[i+c]+=tone[c]*(1-.5*blend);
  px.data[i+3]*=blend;
 }
 pg.putImageData(px,0,0);g.setTransform(tf[0]*w,tf[3]*h,tf[1]*w,tf[4]*h,tf[2]*w,tf[5]*h);g.drawImage(patch,0,0,1,1);g.setTransform(1,0,0,1,0,0);
 return {original,updated:canvas.toDataURL("image/png"),width:w,height:h};
}
const supported=[["4096x2048",2],["3072x2048",1.5],["2048x2048",1],["2048x3072",2/3]] as const;
export function ParentArtworkReview({parent,child}:{parent:MapRow;child?:MapRow}){
 const qc=useQueryClient(),{data:maps=[]}=useMaps(parent.project_id),{data:lore=[]}=useLoreIndex(parent.project_id);
 const current=maps.find(m=>m.id===parent.id)??parent,original=useSignedUrl(current.image_path),active=useSignedUrl(displayArtworkPath(current));
 const history=visualHistory(current),shown=activeVisual(current);
 const features=useFeatures(current.id),layers=useLayers(current.project_id);
 const world=current.scale==="world",blank=isBlankWorld(current),maskReady=!world||(!features.isPending&&!features.isError&&!layers.isPending&&!layers.isError);
 const landIds=new Set((layers.data??[]).filter(l=>l.category==="landmass").map(l=>l.id));
 const drawn=(features.data??[]).filter(f=>!f.is_secret&&f.valid_from==null&&f.valid_to==null&&landIds.has(f.layer_id??"")).flatMap(f=>readDrawing(f)??[]);
 const masks=world?worldMasks(features.data??[],layers.data??[],current.width??1,current.height??1).filter(m=>!m.loreId||lore.some(e=>e.id===m.loreId&&!e.is_secret&&isCanonical(e.properties)&&(!current.realm_id||!e.realm_id||current.realm_id===e.realm_id))):[];
 const featureBasis=JSON.stringify((features.data??[]).map(f=>[f.id,f.updated_at]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 const allChildren=maps.filter(m=>m.parent_map_id===current.id&&m.project_id===current.project_id&&!!m.image_path&&(!m.realm_id||!current.realm_id||m.realm_id===current.realm_id)&&(!m.lore_entry_id||lore.some(e=>e.id===m.lore_entry_id&&!e.is_secret&&isCanonical(e.properties))));
 const children=allChildren.filter(c=>(c.style_ref??DEFAULT_STYLE_REF)===(current.style_ref??DEFAULT_STYLE_REF));
 const [selected,setSelected]=useState<string[]>(()=>child&&children.some(c=>c.id===child.id)?[child.id]:children.filter(c=>childSyncStatus(current,c)==="Update available").slice(0,8).map(c=>c.id)),[preview,setPreview]=useState<{original:string|null;updated:string;width:number;height:number}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[mix,setMix]=useState(1),[approved,setApproved]=useState(false),[kind,setKind]=useState<"blend"|"regenerated"|"terrain">("blend"),[check,setCheck]=useState<{aspectMatches:boolean;coastAgreement:number|null;landRetention:number|null}|null>(null),[basis,setBasis]=useState("");
 const chosen=children.filter(c=>selected.includes(c.id));
 const validChild=(c:MapRow)=>{const tf=validMapTransform(c.transform);return !!tf&&coverageFromAffine(tf).every(v=>v.every(n=>n>=-1e-6&&n<=1+1e-6));};
 const calibrated=chosen.length===selected.length&&chosen.every(c=>c.calibration_status==="calibrated"&&validChild(c));
 const physical=useQuery({queryKey:["parent-visual-physical",current.id,current.image_path,current.updated_at],queryFn:()=>loadDetailPhysical(current,spanOf(current.id,maps)),retry:1,staleTime:0});
 const coast=world&&maskReady&&physical.data?worldMaskCoast(current,features.data??[],layers.data??[],physical.data.plan,physical.data.water):null;
 const plan=world?(coast?.landmasses?.length?{...coast,rivers:physical.data?.water?.rivers??physical.data?.plan?.rivers??[]}:null):physical.data?.plan?{...physical.data.plan,lakes:physical.data.water?.lakes??physical.data.plan.lakes,rivers:physical.data.water?.rivers??physical.data.plan.rivers}:null;
 const aspect=current.width&&current.height?current.width/current.height:0,size=supported.find(s=>Math.abs(Math.log(aspect/s[1]))<.01)?.[0];
 const parchment=(current.style_ref??DEFAULT_STYLE_REF)==="builtin:parchment";
 const [renderModel,setRenderModel]=useState("");
 const [quality,setQuality]=useState<RenderQuality>(DEFAULT_RENDER_QUALITY);
 const renderSize=size?renderRequestSize(renderModel,size,quality):undefined;
 const compatible=!renderModel||!!size&&renderModels("refresh",size).some(m=>m.id===renderModel);
 const guide=useTerrainPaint(masks,coast,FULL_FRAME,current.width??1,current.height??1,parchment,current.style_ref==="builtin:satellite");
 const registeredWidth=spanOf(current.id,maps)??current.span_km??physical.data?.plan?.spanKm;
 const satellite=current.style_ref==="builtin:satellite";

 const blueprint=useBlueprint(current);
 const zoneFeatures=(features.data??[]).filter(f=>!f.is_secret&&(!f.layer_id||(layers.data??[]).some(l=>l.id===f.layer_id&&l.visible&&l.category!=="fog")));
 const ownZones=(blueprint.data?.zones??[]).map(z=>resolveZone(z,zoneFeatures,lore,current,registeredWidth)).filter((z):z is RenderZone=>!!z);
 const childBlueprints=useQuery({queryKey:["atlas-child-blueprints",current.id,chosen.map(c=>[c.id,c.updated_at,c.transform])],enabled:chosen.length>0&&calibrated,queryFn:async()=>Promise.all(chosen.map(async c=>({id:c.id,doc:await readBlueprint(c),features:await qc.fetchQuery({...featuresQuery(c.id),staleTime:0})}))),staleTime:0,retry:1});
 const offered=calibrated?(childBlueprints.data??[]).flatMap(item=>{const c=chosen.find(c=>c.id===item.id),tf=c&&validMapTransform(c.transform);if(!c||!tf)return [];return projectZones(item.doc.zones.map(z=>resolveZone(z,item.features.filter(f=>!f.is_secret&&(!f.layer_id||(layers.data??[]).some(l=>l.id===f.layer_id&&l.visible&&l.category!=="fog"))),lore,c,spanOf(c.id,maps))).filter((z):z is RenderZone=>!!z&&z.kind!=="settlement"),tf);}):[];
 const instructions=[...ownZones,...offered];
 const zoneBrief=blueprintPrompt(blueprint.data?.brief??"",instructions,current.scale,registeredWidth,lore,current.width&&current.height?current.height/current.width:undefined);
 const blueprintReady=!!blueprint.data&&!blueprint.isPending&&!blueprint.isError;
 const childBlueprintReady=!chosen.length||!calibrated||!!childBlueprints.data&&!childBlueprints.isError&&!childBlueprints.isPending;
 const locked=(blueprint.data?.zones??[]).filter(z=>z.locked||z.kind==="protected").map(z=>ownZones.find(r=>r.id===z.id)?.geometry??z.geometry);
 async function checkBlueprints(checkChildren:boolean){if(JSON.stringify(await readBlueprint(current))!==JSON.stringify(blueprint.data))throw Error("Render instructions changed. Reopen the preview.");if(checkChildren)for(const c of chosen){const item=(childBlueprints.data??[]).find(b=>b.id===c.id);if(!item||JSON.stringify(await readBlueprint(c))!==JSON.stringify(item.doc))throw Error("Child render instructions changed. Reopen the preview.");}}
 const worldWidth=world?scaleWidthKm("world",registeredWidth):null,requestPixels=renderSize?Number(renderSize.split("x")[0]):null;
 const layerBasis=JSON.stringify((layers.data??[]).map(l=>[l.id,l.category,l.visible]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 const snapshot=JSON.stringify([current.id,current.image_path,displayArtworkPath(current),current.updated_at,satellite,parchment,renderModel,quality,registeredWidth,featureBasis,layerBasis,blueprint.data,childBlueprints.data?.map(x=>[x.id,x.doc,x.features.map(f=>[f.id,f.updated_at])]),zoneBrief,plan,physical.data?.elevation,world?masks.map(m=>[m.id,m.meta,m.loreId]):null,chosen.map(c=>[c.id,c.updated_at,c.image_path,c.transform])]);
 useEffect(()=>{setPreview(null);setCheck(null);setApproved(false);setError("");},[snapshot]);
 async function compose(includeChildren=true,includeDraftLand=true){
  if(!active.data||!original.data)throw Error("Map images are unavailable.");
  const base=await loadImage(active.data),width=base.naturalWidth,height=base.naturalHeight;
  if(Math.max(width,height)>8192||width*height>16777216)throw Error("This parent resolution is too large for safe browser blending.");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;canvas.getContext("2d")!.drawImage(base,0,0,width,height);
  const before=canvas.toDataURL("image/jpeg",.94);
  if(blank&&includeDraftLand){const g=canvas.getContext("2d")!;for(const d of drawn){if(shown?.terrain?.[d.id]===landDigest(d))continue;g.beginPath();d.ring.forEach(([x,y],i)=>i?g.lineTo(x*width,y*height):g.moveTo(x*width,y*height));g.closePath();g.fillStyle=DRAW_LAND_FILL;g.fill();}}
  let updated=canvas.toDataURL("image/png");
  const area=(c:MapRow)=>{const t=validMapTransform(c.transform);return t?Math.abs(t[0]*t[4]-t[1]*t[3]):0;};
  for(const c of includeChildren?[...chosen].sort((a,b)=>area(b)-area(a)||a.id.localeCompare(b.id)):[]){
   const tf=validMapTransform(c.transform);if(!tf||!validChild(c))throw Error("A selected child footprint is invalid.");
   const path=displayArtworkPath(c);if(!path)throw Error("Child artwork is missing.");
   const signed=await supabase.storage.from("project-files").createSignedUrl(path,120);if(signed.error||!signed.data?.signedUrl)throw Error("Could not read "+c.name);
   updated=(await previewBlend(updated,signed.data.signedUrl,tf)).updated;
  }
  return {original:before,updated,width,height};
 }
 async function reviewCandidate(updated:string,original:string|null){
  const review=await reviewDetailArtwork(updated,plan,aspect);
  const candidate=await loadImage(updated),width=candidate.naturalWidth,height=candidate.naturalHeight;
  setPreview({original,updated,width,height});
  setCheck({...review,aspectMatches:review.aspectMatches&&Math.abs(Math.log((width/height)/aspect))<=.01&&(aspect!==2||width===2*height)});
  setMix(1);
 }
 async function previewParchment(){
  if(busy||!blueprintReady||!parchment||!maskReady||physical.isPending||physical.isError||!plan?.landmasses?.length||!active.data)return;
  setBusy(true);setError("");setApproved(false);setPreview(null);setCheck(null);setBasis(snapshot);setKind("terrain");
  try{
   // Work directly from the displayed revision. Leave unrendered drawings,
   // child selections and water repairs for their own explicit actions.
   await checkBlueprints(false);
   const updated=await protectZoneArtwork(await blendParchment(active.data,plan),active.data,locked);
   if(updated===active.data)throw Error("No parchment colour was found on the registered land. Render the terrain first.");
   await reviewCandidate(updated,null);
  }catch(e){setError(e instanceof Error?e.message:"Parchment preview failed.");}finally{setBusy(false);}
 }
 async function render(regenerate:boolean,repair=false,previewSatellite=false,blendShore=false){
  const surface=satellite||previewSatellite?{scale:current.scale,spanKm:registeredWidth,masks:[...masks,...marineZoneMasks(regenerate?instructions:ownZones)],polarSettings:physical.data?.plan?.polarSettings,rivers:plan?.rivers??physical.data?.water?.rivers}:undefined;
  if(busy||!blueprintReady||!maskReady||physical.isPending||physical.isError||(!repair&&chosen.length!==selected.length)||!active.data||!original.data||world&&!plan)return;
  if(regenerate&&(!childBlueprintReady||zoneBrief.length>12000||!size||!compatible||!calibrated||guide.error)||repair&&!world)return;
  setBusy(true);setError("");setApproved(false);setPreview(null);setCheck(null);setBasis(snapshot);
  try{
   // Use the immutable ocean as fallback before any paid request. Only
   // registered land may receive AI or child terrain.
   await checkBlueprints(regenerate);
   const cleanWater=world?await worldOceanReference(original.data,plan!,masks):null;
   let p=await compose(!repair,!repair);
   setKind(repair?"terrain":regenerate?"regenerated":"blend");
   if(cleanWater)p={...p,updated:!regenerate&&surface
     ?await preserveDetailOcean(p.updated,cleanWater,plan,undefined,false,blendShore?{...surface,shoreOnly:true,generatedWater:true}:surface)
     :await preserveDetailOcean(p.updated,cleanWater,plan)};
   if(regenerate){
    const [w,h]=renderSize!.split("x").map(Number);
    // Reference remains the registered complete parent, including reviewed
    // child contributions and accepted physical guides. Never change map size.
    const artwork=satellite&&world&&coast&&hasSandyCoast(masks)
      ?await applySandyCoast(p.updated,masks,coast,{satellite:true,spanKm:registeredWidth})
      :p.updated;
    const reference=await refreshOceanReference(current,maps,artwork,plan);
    const ref=await cropRegion(reference.art,{x0:0,y0:0,x1:1,y1:1},Math.min(w,1536),Math.round(Math.min(w,1536)/aspect),[],{plan,anchors:[],zones:zoneGuideRings(instructions)});
    const form=new FormData();form.set("project_id",current.project_id);form.set("kind","refresh");if(renderModel)form.set("render_model",renderModel);if(renderModel===ATLAS_FINAL_GPT)form.set("render_quality",quality);if(world){form.set("world_masks","1");form.set("paint_signature",guide.paint?.signature??"empty");}form.set("map_id",current.id);form.set("basis_image_path",current.image_path!);form.set("style_ref",current.style_ref??DEFAULT_STYLE_REF);form.set("size",size!);form.set("brief",(parchment?"Unify the map with fine sepia penwork and translucent earth-colour washes at this scale. Let terrain follow the relief, with irregular transitions around the painted zones. Preserve registered geography and landmarks. ":world&&satellite?"Recreate the registered orbital map as realistic, true-colour satellite photography. Use current terrain masks for placement and material only; replace all cartoon surfaces, painted boundaries and hard ocean colour blocks with natural fine detail. Preserve the exact geography. ":world?"Refresh the registered world in the selected map style, preserving the exact established geography and naturally blending materials. ":"Unify the parent artwork and reviewed child details at the parent scale. Preserve all established positions and physical geography. ")+(plan?"Cyan lines are accepted coastline and water guides, not visible artwork.":""));if(zoneBrief)form.set("zone_brief",zoneBrief);form.append("image",ref.file);
    let result:string|undefined;
    await generateMap(form,(src,final)=>{if(final)result=src;});
    if(!result)throw Error("No completed regenerated artwork was returned.");
    // Blend suitable generated satellite sea only into registered water.
    // Never bypass the coastline lock or the author's marine masks.
    let updated=surface
      ?await preserveDetailOcean(result,cleanWater??reference.art,reference.coast,undefined,false,{...surface,generatedWater:true})
      :await preserveDetailOcean(result,cleanWater??reference.art,reference.coast);
    if(blank&&current.width&&current.height){const image=await loadImage(updated);if(Math.abs(Math.log((image.naturalWidth/image.naturalHeight)/aspect))>.01)throw Error("The generated map has the wrong proportions.");const canvas=document.createElement("canvas");canvas.width=current.width;canvas.height=current.height;canvas.getContext("2d")!.drawImage(image,0,0,canvas.width,canvas.height);updated=canvas.toDataURL("image/png");}
    const washCoast=plan??reference.coast;
    if(parchment&&washCoast?.landmasses?.length)updated=await blendParchment(updated,washCoast,{amount:.7});
    p={...p,updated};
   }
   // The ocean lock preserves the shoreline. Add a narrow, landward
   // sandy edge only after the final resample, including for a free repair.
   if(world&&coast&&hasSandyCoast(masks)&&!blendShore){
     const updated=await applySandyCoast(p.updated,masks,coast,{spanKm:registeredWidth,satellite:!!surface});
     if(repair&&updated===p.updated)toast.info("No visible sand reaches the coast. Paint across the land and sea edge under Water.");
     p={...p,updated};
   }
   p={...p,updated:await protectZoneArtwork(p.updated,active.data,locked)};
   await reviewCandidate(p.updated,p.original);
  }catch(e){setError(e instanceof Error?e.message:"Artwork review failed.");}finally{setBusy(false);}
 }
 const safe=blueprintReady&&!!preview&&!!check?.aspectMatches&&(check.coastAgreement===null||check.coastAgreement>=80)&&(check.landRetention===null||check.landRetention>=80)&&maskReady&&(kind==="terrain"||calibrated)&&basis===snapshot&&!physical.isError&&!physical.isPending&&(!current.scale.includes("world")||!!plan)&&approved&&(!current.visual_artwork||!!history)&&(history?.revisions.length??0)<MAX_VISUAL_REVISIONS;
 async function save(){if(!safe||!preview||busy)return;setBusy(true);try{await checkBlueprints(kind==="regenerated");const physicalNow=await loadDetailPhysical(current,spanOf(current.id,maps));if(JSON.stringify(physicalNow)!==JSON.stringify(physical.data))throw Error("Physical terrain changed. Review the current terrain before approving artwork.");{const [fresh,freshLayers]=await Promise.all([qc.fetchQuery({...featuresQuery(current.id),staleTime:0}),qc.fetchQuery({...layersQuery(current.project_id),staleTime:0})]);if(JSON.stringify(fresh.map(f=>[f.id,f.updated_at]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))!==featureBasis||JSON.stringify(freshLayers.map(l=>[l.id,l.category,l.visible]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))!==layerBasis)throw Error("Terrain masks or geography changed. Generate again.");}await saveVisualArtwork(current,kind==="terrain"?[]:chosen,preview.updated,kind,[...new Set([...(shown?.children??[]),...(kind==="terrain"?[]:selected)])],undefined,world&&drawn.length>0&&kind!=="terrain"?{...shown?.terrain,...Object.fromEntries(drawn.filter(d=>kind==="regenerated"||chosen.some(c=>childCoversOutline(c,d.ring))).map(d=>[d.id,landDigest(d)]))}:undefined);if(kind==="regenerated"&&blueprint.data?.zones.length){const prior=blueprint.data;try{await saveBlueprint(current,{...prior,zones:prior.zones.map(z=>{const resolved=ownZones.find(r=>r.id===z.id);return resolved&&!z.locked&&z.kind!=="protected"&&z.kind!=="settlement"?{...z,rendered:zoneSignature(resolved)}:z;})},prior);await qc.invalidateQueries({queryKey:blueprintKey(current)});}catch{toast.warning("Artwork saved; render zone status could not be updated.");}}await qc.invalidateQueries({queryKey:qk.maps(current.project_id)});toast.success(preview.original===null?"Parchment blended. Previous artwork retained in history.":kind==="terrain"?"World coastline repaired. Previous artwork retained in history.":"Visual artwork approved. Physical geography retained.");setPreview(null);setApproved(false);}catch(e){setError(e instanceof Error?e.message:"Save failed.");}finally{setBusy(false);}}
 async function restore(id:string|null){if(busy)return;setBusy(true);try{await restoreVisualArtwork(current,id);await qc.invalidateQueries({queryKey:qk.maps(current.project_id)});toast.success(id?"Visual revision restored":"Original artwork restored");}catch(e){setError(e instanceof Error?e.message:"Restore failed.");}finally{setBusy(false);}}
 return <div className="space-y-3"><p className="text-sm">Refresh {current.name} using calibrated child maps or regenerate its complete visual artwork. The original image remains the physical reference; approved visual revisions can be restored at any time.</p>
 {world&&worldWidth&&requestPixels&&<p className="text-xs text-muted-foreground">{parchment?"Parchment overview":"Orbital overview"} · {registeredWidth?"":"approximately "}{Math.round(worldWidth).toLocaleString()} km wide · {kmPerPixel(worldWidth,requestPixels)?.toPrecision(3)} km per pixel at requested resolution. Small features appear only as fine terrain texture; closer detail belongs in child maps.</p>}

 {parchment&&!!plan?.landmasses?.length&&<section className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
   <h3 className="text-sm font-medium">Parchment washes</h3>
   <p className="text-xs text-muted-foreground">Soften colour bands on the current artwork and keep the ink sharp. Render again to redraw peaks and forests with more natural edges.</p>
   <Button variant="outline" className="min-h-11 w-full" disabled={busy||!blueprintReady||!maskReady||!active.data||physical.isPending||physical.isError}
     onClick={()=>void previewParchment()}>Blend parchment · free</Button>
 </section>}
 {world&&maskReady&&coast&&<section className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
   <h3 className="text-sm font-medium">Satellite water</h3>
   <p className="text-xs text-muted-foreground">Blend coastal shallows into the deep ocean at world scale.{hasSandyCoast(masks)?" Includes your painted beaches.":""} Review the coastline before saving.</p>
   <div className="flex flex-wrap gap-2">
     {satellite&&<Button variant="outline" className="min-h-11" disabled={busy||!plan||!active.data||!original.data||physical.isPending||physical.isError} onClick={()=>void render(false,true,true,true)}>Blend coastline · free</Button>}
     <Button variant="outline" className="min-h-11" disabled={busy||!plan||!active.data||!original.data||physical.isPending||physical.isError}
       onClick={()=>void render(false,true,true)}>Preview satellite water · free</Button>
   </div>
 </section>}
 {world&&maskReady&&coast&&<TerrainPaintPreview {...guide}/>}
 {world&&<p className="text-xs text-muted-foreground">{maskReady?`${masks.length} saved terrain masks or compatible older footprints. Review the complete world before applying the result.`:"Reading world terrain masks…"}</p>}
 {!blueprintReady&&<p role="status" className="text-xs">{blueprint.isError?"Saved instructions could not be read. Reopen the panel to retry.":"Reading map instructions…"}</p>}
 {blueprintReady&&<p className="text-xs text-muted-foreground">{ownZones.length} local zones · {locked.length} protected · {offered.length} child instructions offered. Settlement artwork still follows the verified lore whitelist.</p>}
 {zoneBrief.length>12000&&<p role="alert" className="text-xs text-destructive">Instructions exceed the render limit. Select fewer child maps or shorten their instructions.</p>}
 {!calibrated&&<p className="text-xs text-amber-600">Preview only: every selected child must have calibrated placement before approval or AI regeneration.</p>}
 {physical.isPending?<p className="text-xs">Reading accepted geography…</p>:physical.isError?<Button variant="outline" onClick={()=>void physical.refetch()}>Retry physical data read</Button>:!plan?<p className="text-xs text-muted-foreground">No accepted coastline plan. A whole-world render is disabled until the coastline is registered; existing artwork is safe.</p>:<p className="text-xs text-muted-foreground">Registered coastline and water guides are locked. {satellite?"Generated sea texture blends into the registered ocean; marine masks retain priority.":"Ocean masks change marine tones without adding land."}</p>}
 {size&&<RenderModelPicker kind="refresh" size={size} value={renderModel} onChange={setRenderModel} quality={quality} onQualityChange={setQuality} disabled={busy}/>}
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||!blueprintReady||!maskReady||!chosen.length||!active.data||!original.data||physical.isPending||physical.isError||world&&!plan} onClick={()=>void render(false)}>Synchronise selected children · free</Button>{size&&<SparkButton actions={mapCoinActions(renderSize??size)} disabled={busy||!blueprintReady||!childBlueprintReady||zoneBrief.length>12000||!compatible||!!guide.error||!maskReady||!calibrated||physical.isPending||physical.isError||!active.data||!original.data||current.scale==="world"&&!plan} onClick={()=>void render(true)}>{world?"Render world terrain":"Re-render full parent"}</SparkButton>}{world&&(!satellite||hasSandyCoast(masks))&&<Button variant="outline" disabled={busy||!blueprintReady||!maskReady||!plan||!active.data||!original.data||physical.isPending||physical.isError} onClick={()=>void render(false,true)}>{hasSandyCoast(masks)?"Preview sandy coastline · free":"Repair world coastline · free"}</Button>}</div>
 <section className="rounded border p-2 space-y-2"><p className="text-sm font-medium">Child maps to include</p><Button variant="outline" size="sm" disabled={busy} onClick={()=>setSelected(children.filter(c=>childSyncStatus(current,c)==="Update available"&&validChild(c)).slice(0,8).map(c=>c.id))}>Select pending updates (up to 8)</Button>{allChildren.length>children.length&&<p className="text-xs text-muted-foreground">Other map styles remain independent and are not blended into this parent.</p>}{!children.length&&<p className="text-xs text-muted-foreground">No accessible child maps yet. You can regenerate the current parent artwork alone.</p>}{children.map(c=><label key={c.id} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={busy||!selected.includes(c.id)&&selected.length>=8} checked={selected.includes(c.id)} onChange={e=>setSelected(v=>e.target.checked?[...v,c.id]:v.filter(id=>id!==c.id))}/><span className="min-w-0 flex-1">{c.name}<small className="block text-muted-foreground">{childSyncStatus(current,c)}{pendingDescendantUpdates(c,maps)?" · deeper updates pending; update this child first":""}</small></span></label>)}</section>
 {!child&&<OceanRepair map={current} maps={maps} disabled={busy}/>}
 {!size&&<p className="text-xs">AI regeneration is unavailable for this image aspect ratio; blending remains available.</p>}{busy&&<p role="status" className="text-xs">Preparing or saving artwork…</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {preview&&<><div className="relative overflow-hidden rounded border" style={{aspectRatio:preview.width/preview.height}}><img src={preview.original??active.data??undefined} alt="Current parent artwork" className="absolute inset-0 size-full"/><img src={preview.updated} alt="Candidate artwork" className="absolute inset-0 size-full" style={{opacity:mix}}/></div><div className="flex items-center gap-3 text-xs"><span>Current</span><Slider aria-label="Compare parent artwork" value={[mix]} min={0} max={1} step={.01} onValueChange={([v])=>setMix(v)}/><span>Candidate</span></div>
 {check&&<p className="text-xs">{check.aspectMatches?"Aspect matches.":"Aspect mismatch — cannot approve."} {check.coastAgreement===null?"Coastline comparison inconclusive.":"Approximate land/water agreement "+check.coastAgreement+"% (80% minimum)."} {check.landRetention!==null&&`Land retained: ${check.landRetention}% (80% minimum).`} Visually verify mountains, rivers, landmarks and child placement; this diagnostic cannot prove exact alignment.</p>}
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} disabled={busy} onChange={e=>setApproved(e.target.checked)}/>I have reviewed the artwork, geometry and placements. Approve visual revision only.</label><div className="flex flex-wrap gap-2"><Button disabled={!safe||busy} onClick={()=>void save()}>Approve &amp; use artwork</Button><Button variant="outline" asChild><a href={preview.updated} download="parent-artwork-preview.png">Export candidate</a></Button></div></>}
 <section className="rounded border p-2 space-y-2"><p className="font-medium text-sm">Reversible artwork history</p>{current.visual_artwork&&!history&&<p className="text-xs text-destructive">Stored revisions no longer match the original map basis; they are not displayed.</p>}<Button variant={!shown?"secondary":"outline"} disabled={!history||!shown||busy} onClick={()=>void restore(null)}>Use original artwork</Button>{history?.revisions.slice().reverse().map(r=><div className="flex justify-between items-center gap-2" key={r.id}><span className="text-xs">{r.kind} · {r.createdAt.slice(0,10)}{r.id===shown?.id?" · active":""}</span><Button size="sm" variant="outline" disabled={busy||r.id===shown?.id} onClick={()=>void restore(r.id)}>Restore</Button></div>)}</section>
 {allChildren.length>0&&<PhysicalContributionReview parent={current} children={allChildren} initialChildId={child?.id}/>}
 <AtlasReconciliation key={current.id+":"+(child?.id??"parent")} parent={current} children={allChildren} initialChildId={child?.id}/>
 <p className="text-xs text-muted-foreground">Artwork approval itself changes no terrain, coastline, lore, coordinate or historical record. Child maps already incorporated in the active render will not be drawn a second time on top of it.</p></div>;
}
