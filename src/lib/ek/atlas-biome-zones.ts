import {NATURAL_BIOMES,FANTASY_BIOMES,type LoreBiome} from "./climate";
import {isCanonical} from "./canon-status";
import type {CoastlineLoreEntry} from "./atlas-silhouette-lore";
import {clipBiomeProposalToDryLand,MAX_BIOME_ZONE_TOTAL} from "./map-biome-clipping";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
import type {Pt} from "./geometry";
import type {WorldPlan,WorldPlanDraft,BiomeZoneReview} from "./world-plan";
import type {GuidedRequest} from "./atlas-guided-draft";

const key=(v:string)=>v.trim().toLowerCase();
const words=(v:string)=>key(v).replace(/[^a-z0-9]+/g," ").trim();
const contains=(text:string,name:string)=>!!words(name)&&(" "+words(text)+" ").includes(" "+words(name)+" ");

/** Same-world, non-secret, established lore; never pool ambiguous realms. */
export function biomeStageLoreScope(entries:readonly CoastlineLoreEntry[],focusId:string|null){
 const safe=entries.filter(e=>!e.is_secret&&isCanonical(e.properties)&&["world","continent","region","biome"].includes(e.type));
 const worlds=safe.filter(e=>e.type==="world"),focus=focusId?safe.find(e=>e.id===focusId):undefined;
 if(focusId&&!focus)return [];
 if(!focus&&(worlds.length>1||worlds.length===0&&new Set(safe.map(e=>e.realm_id)).size>1))return [];
 const chosen=focus??worlds[0];
 if(!chosen)return safe;
 if(worlds.filter(e=>e.realm_id===chosen.realm_id).length>1)return [];
 return safe.filter(e=>e.realm_id===chosen.realm_id);
}

export function recoverBiomeZones(plan:WorldPlan,request:GuidedRequest,proposals:WorldPlanDraft["biomes"],custom:LoreBiome[],loreText=""){
 const zones:WorldPlan["biomes"]=[],review:BiomeZoneReview={accepted:0,adjusted:[],omitted:[]};
 const catalog=[...NATURAL_BIOMES.map(b=>({id:b.id,name:b.label,fantasy:false})),...FANTASY_BIOMES.map(b=>({id:b.id,name:b.label,fantasy:true}))];
 const own=custom.slice(0,20),definitions=[...own,...catalog];
 const requested=new Set(request.requestedBiomes);
 const source=request.brief+" "+loreText;
 let vertices=0;
 for(const proposal of proposals.slice(0,40)){
  const kind=proposal.kind.trim().slice(0,80)||"Unnamed zone";
  const omit=(reason:BiomeZoneReview["omitted"][number]["reason"])=>review.omitted.push({kind,reason});
  // Exact IDs take priority. Resolve a display name only if unambiguous.
  const exact=definitions.find(b=>key(b.id)===key(kind));
  const named=definitions.filter(b=>key(b.name)===key(kind));
  const def=exact??(named.length===1?named[0]:undefined);
  if(!def){omit("unknown");continue;}
  const authored=own.some(b=>b.id===def.id);
  if(def.fantasy&&!authored&&!requested.has(def.id)&&!contains(source,def.id)&&!contains(source,def.name)){omit("unsupported-fantasy");continue;}
  const outline=loreBoundary("biome",proposal.pts.map(p=>[p.x,p.y] as Pt),40);
  if(!outline){omit("invalid-outline");continue;}
  const geometry=clipBiomeProposalToDryLand(outline,plan.landmasses??[],plan.lakes.map(l=>l.pts));
  // Reject essentially misplaced proposals rather than accepting slivers.
  if(!geometry||polygonArea(geometry)<Math.max(.00004,polygonArea(outline)*.30)){omit("outside-dry-land");continue;}
  if(vertices+geometry.length>MAX_BIOME_ZONE_TOTAL){omit("geometry-budget");continue;}
  vertices+=geometry.length;
  if(Math.abs(polygonArea(geometry)-polygonArea(outline))>1e-8)review.adjusted.push(def.name.slice(0,80));
  zones.push({kind:def.id,fantasy:def.fantasy,pts:geometry,reason:proposal.reason.slice(0,300)});
 }
 review.accepted=zones.length;
 if(proposals.length&&!zones.length)throw Error("None of Spark’s proposed biome zones could be placed on approved dry land using known biome kinds. Your natural climate biomes are still available: choose Generate natural biomes · free, or retry the lore zones.");
 return {zones,customBiomes:own.filter(b=>zones.some(z=>z.kind===b.id)),review};
}
