import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {changeGuidedDraft,guidedDraftSchema,startGuidedRegionPlanning,finishGuidedRegionPlanning,type GuidedRevision} from "../atlas-guided-draft";
import {readNamedCatalog,readNamedBodies,recoverAuthoredNamedRegions} from "../atlas-named-geography-data";
import {eligibleNamedTarget,mergeNamedRegionBatch,prepareContinentMatches,mergeContinentMatches,validateNamedLore,namedAreaLayer,namedLayerForArea,reconcileNamedRegions} from "../atlas-named-geography";
import {compactContinentSuggestionSchema,compactNamedRegionProposalSchema} from "../atlas-named-geography-schema";
import {coastlinePromptRings} from "../coastline-prompt-summary";
import {polygonArea} from "../landmass";
import {bbox} from "../geometry";
import {landmassRole} from "../atlas-silhouette-lore";
import {regionPayloadBytes} from "../atlas-region-vectors";
import {effortFor,modelFor} from "../spark-modes";
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),kind:z.enum(["continents","regions","authored","reconcile"]),entryIds:z.array(z.string().uuid()).max(30).default([])});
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
  if(data.kind!=="continents"&&(!g?.continentsApproved||g.approved))throw Error("Approve continent identities before proposing named regions.");
  if(data.kind==="reconcile"){
   const budget=Math.max(0,Math.min(155000,370000-regionPayloadBytes({...d,namedGeography:{...g!,areas:[]}})));
   const result=reconcileNamedRegions(g!,catalog,coast,budget);
   await checkRole();
   const fresh=await readNamedCatalog(context.supabase,data.projectId,d.request.focusEntryId,coast);validateNamedLore(result.next,fresh,coast);
   return {ok:true as const,current:await store.appendGuidedRevision(scope,row.revision,guidedDraftSchema.parse({...d,namedGeography:result.next,error:null}))};
  }
  if(data.kind==="authored"){
   const budget=Math.max(0,Math.min(155000,370000-regionPayloadBytes({...d,namedGeography:{...g!,areas:[]}})));
   const result=await recoverAuthoredNamedRegions(context.supabase,data.projectId,g!,catalog,coast,budget);
   if(!result.recovered)throw Error(result.recognized?"No additional authored extents fit this coastline. Existing placements are unchanged.":"No additional regions have an explicit compatible coordinate frame. Use Spark for unresolved regions.");
   await checkRole();
   const fresh=await readNamedCatalog(context.supabase,data.projectId,d.request.focusEntryId,coast);validateNamedLore(result.next,fresh,coast);
   return {ok:true as const,current:await store.appendGuidedRevision(scope,row.revision,guidedDraftSchema.parse({...d,namedGeography:result.next,error:null}))};
  }
  const targets=catalog.regions.filter(t=>data.entryIds.includes(t.entry.id));
  if(data.kind==="regions"&&(!targets.length||new Set(data.entryIds).size!==targets.length||new Set(targets.map(t=>t.group)).size!==1||new Set(targets.map(t=>namedAreaLayer(t.entry))).size!==1||targets.some(t=>!eligibleNamedTarget(g!,t,coast))))throw Error("Choose a batch of up to 30 eligible regions from one classified layer and parent continent or marine group.");
  const matching=data.kind==="continents"?prepareContinentMatches(catalog,coast,g?.assignments??[]):null;
  if(matching&&!matching.missing.length){
   if(matching.fixed.length===(g?.assignments.length??0))throw Error("All named continent identities are already assigned. Review and approve them or adjust an outline manually.");
   const next=changeGuidedDraft(d,{kind:"setNamedContinents",realmId:catalog.world.realm_id,assignments:matching.fixed});
   validateNamedLore(next.namedGeography!,catalog,coast);await checkRole();
   return {ok:true as const,current:await store.appendGuidedRevision(scope,row.revision,next)};
  }
  const ids= data.kind==="continents"?catalog.continents.map(e=>e.id):targets.map(t=>t.entry.id);
  if(!ids.length)throw Error("No eligible lore entries in this group.");
  const bodies=await readNamedBodies(context.supabase,data.projectId,ids);
  const details=new Map([...bodies].map(([id,body])=>[id,body.slice(0,1600)]));
  const names=new Map(catalog.continents.map(e=>[e.id,e.name]));
  const anchors=coast.rings.map((geometry,index)=>({index,geometry,label:g?.assignments.find(a=>a.anchor===index)?names.get(g.assignments.find(a=>a.anchor===index)!.entryId)??"Landmass "+(index+1):"Landmass "+(index+1)}));
  const rings=coastlinePromptRings(coast.rings);
  const legend=anchors.map(a=>({anchor:a.index,mapNumber:a.index+1,name:a.label,area:Math.round(polygonArea(a.geometry)*100000)/100000,outline:rings[a.index]}));
  const id=crypto.randomUUID(),next=startGuidedRegionPlanning(d,id);
  reserved=await store.appendGuidedRevision(scope,row.revision,next);
  const running=reserved,{charged}=await import("./coins.server"),{runStructured}=await import("./seed.server");
  const result=await charged(context.userId,"write",async mode=>{
   let finished=finishGuidedRegionPlanning(running.draft,id,null);
   if(data.kind==="continents"){
    const prepared=matching!;
    const answer=await runStructured(compactContinentSuggestionSchema,"Match only the unmatched existing fictional continent records to unused zero-based anchor indices. The provided fixedLore assignments are locked; NEVER change or duplicate them. Use the numbered geometry summaries, geographic descriptions, approximate landmass sizes and bounds [west,north,east,south]. Distinguish permanent polar land from the largest non-polar mainland. A major mainland or pole needs one primary outline, while a named island chain may match several islands. Small unclaimed islands can remain unassigned. Do not redraw, invent entries, or return explanations. Return compact matches of lore index and anchor index only; omit genuinely uncertain matches.",JSON.stringify({world:catalog.world.name,poles:coast.poles,continents:catalog.continents.map((entry,lore)=>({lore,name:entry.name,role:landmassRole(entry),summary:(entry.summary??"").slice(0,700),facts:facts(entry).facts.slice(0,6),description:details.get(entry.id)?.slice(0,800),locked:!prepared.missing.some(m=>m.lore===lore)})),landmasses:prepared.summary,unmatchedLore:prepared.missing.map(m=>m.lore)}),null,modelFor("write",mode),effortFor(mode),{label:"atlas continent identity review",maxTokens:12000});
    const assignments=mergeContinentMatches(catalog,coast,prepared,answer.matches);
    if(assignments.length<=(g?.assignments.length??0))throw Error("Spark found no additional eligible continent identities. Your saved matches and coastline are unchanged. Adjust a known outline manually or retry.");
    finished=changeGuidedDraft(finished,{kind:"setNamedContinents",realmId:catalog.world.realm_id!,assignments});
   }else{
    const answer=await runStructured(compactNamedRegionProposalSchema,"Propose one independent simple polygon per requested EXISTING region entry. Coordinates are global normalized [0,1] with north at top, not pixels of an old local continent map. The numbered outlines and confirmed continent identities are immutable. Land and subsurface regions MUST be inside the assigned parent's outline; marine regions MUST be in water, not colored land. Use geographic descriptions, relative position, coastal direction and nearby named features. The supplied layer describes purpose, independent of land/marine/subsurface environment. Explicit principal surface regions must not overlap other principal surface regions; avoid their reviewed bounds, use irregular landscape transitions and leave uncertain gaps. Landforms, local coastal features, watersheds, corridors, frontiers, underground networks and political jurisdictions can overlap principal regions and other independent layers. Sovereign states and jurisdictions are different; do not invent a state or a continuous surveyed border for a road compact, disputed belt or historic claim. Authored X/Y ranges are approximate locator envelopes, not mandated sizes or rectangles; narrow or omit an outline when the actual geography is uncertain. Do not spread them over other continents or force all land to be covered. Do not invent missing names. Use 6–30 boundary points per region, irregular outlines where appropriate, and omit only a genuinely unplaceable entry. Return only exact request-local numeric region indices. Each geometry point is an object with numeric x and y. Use the provided approximate coastline outlines and bounds as coordinate guides; the server clips exact geometry.",JSON.stringify({world:facts(catalog.world),poles:coast.poles,landmasses:legend.map(l=>({...l,outline:targets.some(t=>t.parentEntryId&&g!.assignments.some(a=>a.entryId===t.parentEntryId&&a.anchor===l.anchor))?l.outline:undefined,bounds:bbox(coast.rings[l.anchor])})),confirmedIdentities:g!.assignments.map(a=>({anchor:a.anchor,name:names.get(a.entryId)})),regions:targets.map((t,region)=>({region,...facts(t.entry),kind:t.kind,layer:namedAreaLayer(t.entry),parent:t.parentEntryId?names.get(t.parentEntryId):null,parentAnchors:g!.assignments.filter(a=>a.entryId===t.parentEntryId).map(a=>a.anchor),description:details.get(t.entry.id)})),existingAreas:g!.areas.map(a=>({entryId:a.entryId,name:a.name,layer:namedLayerForArea(a,catalog),kind:a.kind,bounds:bbox(a.geometry)}))}),null,modelFor("write",mode),effortFor(mode),{label:"atlas named region batch",maxTokens:16000});
    const budget=Math.max(0,Math.min(155000,370000-regionPayloadBytes({...finished,namedGeography:{...g!,areas:[]}})));
    const merged=mergeNamedRegionBatch(g!,targets,answer.areas.flatMap(a=>targets[a.region]?[{entryId:targets[a.region].entry.id,geometry:a.geometry.map(p=>[p.x,p.y] as [number,number]),reason:a.reason}]:[]),coast,budget);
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
