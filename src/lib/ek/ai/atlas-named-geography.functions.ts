import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {changeGuidedDraft,guidedDraftSchema,startGuidedRegionPlanning,finishGuidedRegionPlanning,type GuidedRevision} from "../atlas-guided-draft";
import {readNamedCatalog} from "../atlas-named-geography-data";
import {eligibleNamedTarget,mergeNamedRegionBatch,prepareContinentMatches,mergeContinentMatches,validateNamedLore} from "../atlas-named-geography";
import {compactContinentSuggestionSchema,namedRegionProposalSchema} from "../atlas-named-geography-schema";
import {numberedAreaReference} from "../atlas-lore-area-suggestions";
import {coastlinePromptRings} from "../coastline-prompt-summary";
import {plannedLandMask} from "../world-geography";
import {polygonArea} from "../landmass";
import {bbox} from "../geometry";
import {landmassRole} from "../atlas-silhouette-lore";
import {regionPayloadBytes} from "../atlas-region-vectors";
import {effortFor,modelFor} from "../spark-modes";
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),kind:z.enum(["continents","regions"]),entryIds:z.array(z.string().uuid()).max(30).default([])});
const facts=(e:{id:string;name:string;summary?:string|null;properties?:unknown})=>({id:e.id,name:e.name,summary:(e.summary??"").slice(0,1200),facts:(Array.isArray(e.properties)?e.properties:[]).filter(p=>p&&typeof p.key==="string"&&/geograph|location|position|terrain|climat|coast|border|size|extent|north|south|east|west|habitat|water|mountain|region|landmass|description/i.test(p.key)).slice(0,12).map(p=>({key:String(p.key).slice(0,100),value:String(p.value??"").slice(0,300)}))});
export const planNamedAtlasGeography=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 const scope={projectId:data.projectId,userId:context.userId},store=await import("./atlas-guided-draft.server");
 let reserved:GuidedRevision|null=null;
 const checkRole=async()=>{const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});if(role.error||role.data!==true)throw Error("Only current world editors may plan named geography.");};
 try{
  await checkRole();
  const row=await store.readGuidedRevision(scope);
  if(!row||row.revision!==data.expected||!row.draft.coastlineLocked||row.draft.physical||row.draft.planning||row.draft.regionStage!=="open")throw Error("Open the saved region stage on the locked coastline first.");
  const d=row.draft,coast=d.request.approvedCoastlines,g=d.namedGeography,catalog=await readNamedCatalog(context.supabase,data.projectId,d.request.focusEntryId,coast);
  if(!catalog||!catalog.world.realm_id)throw Error("Choose a world with resolved geographic lore.");
  if(g)validateNamedLore(g,catalog,coast);
  if(data.kind==="continents"&&g?.continentsApproved)throw Error("Reopen continent identities before suggesting replacements.");
  if(data.kind==="regions"&&(!g?.continentsApproved||g.approved))throw Error("Approve continent identities before proposing named regions.");
  const targets=catalog.regions.filter(t=>data.entryIds.includes(t.entry.id));
  if(data.kind==="regions"&&(!targets.length||new Set(data.entryIds).size!==targets.length||new Set(targets.map(t=>t.group)).size!==1||targets.some(t=>!eligibleNamedTarget(g!,t,coast))))throw Error("Choose a batch of up to 30 eligible regions from one parent continent or marine group.");
  const matching=data.kind==="continents"?prepareContinentMatches(catalog,coast,g?.assignments??[]):null;
  if(matching&&!matching.missing.length){
   if(matching.fixed.length===(g?.assignments.length??0))throw Error("All named continent identities are already assigned. Review and approve them or adjust an outline manually.");
   const next=changeGuidedDraft(d,{kind:"setNamedContinents",realmId:catalog.world.realm_id,assignments:matching.fixed});
   validateNamedLore(next.namedGeography!,catalog,coast);await checkRole();
   return {ok:true as const,current:await store.appendGuidedRevision(scope,row.revision,next)};
  }
  const ids= data.kind==="continents"?catalog.continents.map(e=>e.id):targets.map(t=>t.entry.id);
  if(!ids.length)throw Error("No eligible lore entries in this group.");
  const bodies=await context.supabase.from("lore_entries").select("id,body_text").eq("project_id",data.projectId).eq("is_secret",false).in("id",ids);
  if(bodies.error)throw Error("Could not read the selected geographic descriptions.");
  const details=new Map((bodies.data??[]).map(e=>[e.id,(e.body_text??"").slice(0,1600)]));
  const width=1024,height=512,mask=plannedLandMask({landmasses:coast.rings,lakes:[]},width,height),rgba=new Uint8ClampedArray(mask.length*4);
  for(let i=0;i<mask.length;i++)rgba.set(mask[i]?[46,53,57,255]:[219,234,243,255],i*4);
  const names=new Map(catalog.continents.map(e=>[e.id,e.name]));
  const anchors=coast.rings.map((geometry,index)=>({index,geometry,label:g?.assignments.find(a=>a.anchor===index)?names.get(g.assignments.find(a=>a.anchor===index)!.entryId)??"Landmass "+(index+1):"Landmass "+(index+1)}));
  const display=anchors.slice().sort((a,b)=>polygonArea(b.geometry)-polygonArea(a.geometry)).slice(0,24);
  // Number small islands in the exact coordinate legend even if their
  // on-image labels would obscure the main coastlines.
  const marked=numberedAreaReference(rgba,width,height,display),{encodeAtlasPng}=await import("./atlas-geography-png.server");
  const image="data:image/png;base64,"+encodeAtlasPng(width,height,marked.rgba).toString("base64");
  const rings=coastlinePromptRings(coast.rings);
  const legend=anchors.map(a=>({anchor:a.index,mapNumber:a.index+1,name:a.label,area:Math.round(polygonArea(a.geometry)*100000)/100000,outline:rings[a.index]}));
  const id=crypto.randomUUID(),next=startGuidedRegionPlanning(d,id);
  reserved=await store.appendGuidedRevision(scope,row.revision,next);
  const running=reserved,{charged}=await import("./coins.server"),{runStructured}=await import("./seed.server");
  const result=await charged(context.userId,"write",async mode=>{
   let finished=finishGuidedRegionPlanning(running.draft,id,null);
   if(data.kind==="continents"){
    const prepared=matching!;
    const answer=await runStructured(compactContinentSuggestionSchema,"Match only the unmatched existing fictional continent records to unused zero-based anchor indices. The provided fixedLore assignments are locked; NEVER change or duplicate them. Use the numbered visual reference, geographic descriptions, approximate landmass sizes and bounds [west,north,east,south]. Distinguish permanent polar land from the largest non-polar mainland. A major mainland or pole needs one primary outline, while a named island chain may match several islands. Small unclaimed islands can remain unassigned. Do not redraw, invent entries, or return explanations. Return compact matches of lore index and anchor index only; omit genuinely uncertain matches.",JSON.stringify({world:catalog.world.name,poles:coast.poles,continents:catalog.continents.map((entry,lore)=>({lore,name:entry.name,role:landmassRole(entry),summary:(entry.summary??"").slice(0,700),facts:facts(entry).facts.slice(0,6),description:details.get(entry.id)?.slice(0,800),locked:!prepared.missing.some(m=>m.lore===lore)})),landmasses:prepared.summary,unmatchedLore:prepared.missing.map(m=>m.lore)}),image,modelFor("vision",mode),effortFor(mode),{label:"atlas continent identity review",maxTokens:12000,reasoningEffort:"minimal"});
    const assignments=mergeContinentMatches(catalog,coast,prepared,answer.matches);
    if(assignments.length<=(g?.assignments.length??0))throw Error("Spark found no additional eligible continent identities. Your saved matches and coastline are unchanged. Adjust a known outline manually or retry.");
    finished=changeGuidedDraft(finished,{kind:"setNamedContinents",realmId:catalog.world.realm_id!,assignments});
   }else{
    const answer=await runStructured(namedRegionProposalSchema,"Propose one independent simple polygon per requested EXISTING region entry. Coordinates are global normalized [0,1] with north at top, not pixels of an old local continent map. The numbered outlines and confirmed continent identities are immutable. Land and subsurface regions MUST be inside the assigned parent's outline; marine regions MUST be in water, not colored land. Use geographic descriptions, relative position, coastal direction and nearby named features. Overlap between geographic regions is allowed: these are independent forests, mountains, basins and underground features, not political or mutually exclusive tiles. Do not spread them over other continents or force all land to be covered. Do not invent missing names. Use 6–30 boundary points per region, irregular outlines where appropriate, and omit only a genuinely unplaceable entry. Return exact requested entry IDs. Each geometry point is an object with numeric x and y.",JSON.stringify({world:facts(catalog.world),poles:coast.poles,landmasses:legend.map(l=>({...l,outline:targets.some(t=>t.parentEntryId&&g!.assignments.some(a=>a.entryId===t.parentEntryId&&a.anchor===l.anchor))?l.outline:undefined,bounds:bbox(coast.rings[l.anchor])})),confirmedIdentities:g!.assignments.map(a=>({anchor:a.anchor,name:names.get(a.entryId)})),regions:targets.map(t=>({...facts(t.entry),kind:t.kind,parent:t.parentEntryId?names.get(t.parentEntryId):null,parentAnchors:g!.assignments.filter(a=>a.entryId===t.parentEntryId).map(a=>a.anchor),description:details.get(t.entry.id)})),existingAreas:g!.areas.map(a=>({entryId:a.entryId,name:a.name,bounds:bbox(a.geometry)}))}),image,modelFor("vision",mode),effortFor(mode),{label:"atlas named region batch",maxTokens:24000,reasoningEffort:"low"});
    const budget=Math.max(0,Math.min(155000,370000-regionPayloadBytes({...finished,namedGeography:{...g!,areas:[]}})));
    const merged=mergeNamedRegionBatch(g!,targets,answer.areas.map(a=>({...a,geometry:a.geometry.map(p=>[p.x,p.y] as [number,number])})),coast,budget);
    if(!merged.recovered)throw Error("None of the proposed named outlines fit their parent or water geometry. Existing proposals remain unchanged. Try a smaller batch or review the continent identities.");
    finished=guidedDraftSchema.parse({...finished,namedGeography:merged.next});
   }
   await checkRole();
   const fresh=await readNamedCatalog(context.supabase,data.projectId,d.request.focusEntryId,coast);
   validateNamedLore(finished.namedGeography!,fresh,coast);
   return {ok:true as const,current:await store.appendGuidedRevision(scope,running.revision,finished)};
  });
  if(!result.ok)throw Error(result.error);
  return result;
 }catch(e){
  const error=e instanceof Error?e.message:"Named geography could not be planned.";
  if(reserved?.draft.planning)try{await store.appendGuidedRevision(scope,reserved.revision,finishGuidedRegionPlanning(reserved.draft,reserved.draft.planning.id,error));}catch{/* Retain the recorded attempt, never replay a charge. */}
  return {ok:false as const,error};
 }
});
