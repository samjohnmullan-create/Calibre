import {canonState} from "./canon-status";
import {repeatedLoreFields} from "./lore-editor-fields";
import {readLivingChronology,journeySchedule,LIVING_CHRONOLOGY_KEY} from "./living-chronology";
import {chronologyAxis,convertRealmYear,calendarForRealm,type StoredAnchor,type SharedEvent} from "./chronology";
import {mapIntegrity} from "./atlas-integrity";
import {locationConflicts} from "./atlas-placement-history";
import {readJourneyPlans} from "./chapter-journeys";
import {selectedSpeciesId,loreFact} from "./visual-lore";
import {readRaces,selectedRaceId,groupTraitKeys,groupTraitIssue} from "./species-races";
import {readPreparation,preparationSelections,PREPARATION_KEY} from "./natural-forge";
import {preparationDependencyIssue,ingredientSelectionProfile,productSnapshotStatus,INGREDIENT_PROFILE_KEY,readIngredientProfile} from "./ingredient-profile";
import {isWorldArtworkPath} from "./artwork-reference";
import {galleryLinkedPaths} from "./gallery-cleanup";
import {readKnowledge} from "./character-knowledge";
import type {Database} from "@/integrations/supabase/types";
type Tables=Database["public"]["Tables"];
type Row<K extends keyof Tables>=Tables[K]["Row"];
export type AuditData={
 projectId:string;
 entries:Pick<Row<"lore_entries">,"id"|"project_id"|"name"|"type"|"summary"|"body_text"|"properties"|"start_year"|"end_year"|"mentions"|"realm_id"|"cover_path"|"is_secret"|"updated_at"|"tags">[];
 relationships:Pick<Row<"entity_relationships">,"id"|"project_id"|"source_id"|"target_id"|"rel_type"|"valid_from"|"valid_to"|"notes">[];
 maps:Pick<Row<"maps">,"id"|"project_id"|"name"|"description"|"parent_map_id"|"realm_id"|"image_path"|"coverage"|"transform"|"calibration_status"|"span_km"|"width"|"height"|"lore_entry_id">[];
 features:Pick<Row<"map_features">,"id"|"project_id"|"map_id"|"lore_entry_id"|"kind"|"label"|"note"|"geometry"|"valid_from"|"valid_to"|"is_secret">[];
 chapters:(Pick<Row<"chapters">,"id"|"project_id"|"manuscript_id"|"title"|"summary"|"recap"|"content_text"|"year"|"location_id"|"pov_character_id"|"mentions"|"updated_at">&{year_realm_id?:string|null;journey_plan?:unknown})[];
 books:Pick<Row<"manuscripts">,"id"|"project_id"|"title"|"synopsis"|"updated_at">[];
 realms:Pick<Row<"realms">,"id"|"project_id"|"name"|"description"|"parent_realm_id"|"kind">[];
 eras:(Pick<Row<"eras">,"id"|"project_id"|"name"|"description"|"start_year"|"end_year">&{calendar_id?:string|null})[];
 calendars?:Pick<Row<"calendars">,"id"|"project_id"|"realm_id"|"name"|"year_format"|"year_suffix"|"before_year_label"|"year_zero_label"|"is_default">[];
 anchors?:StoredAnchor[];
 sharedEvents?:SharedEvent[];
 gallery:Pick<Row<"lore_gallery_images">,"id"|"project_id"|"lore_entry_id"|"caption"|"storage_path">[];
};
export const AUDIT_AREAS=["Chronology","Characters & species","Relationships","Atlas","Alchemy","Writing","Media","Lore & canon","World logic"] as const;
export type AuditArea=typeof AUDIT_AREAS[number];
export type AuditSeverity="conflict"|"review"|"opportunity";
export type AuditRef={kind:"lore"|"map"|"chapter"|"book"|"realm"|"era"|"relationship"|"feature"|"media";id:string;label:string;bookId?:string;mapId?:string;entryId?:string};
export type AuditFinding={id:string;area:AuditArea;severity:AuditSeverity;title:string;detail:string;suggestion:string;refs:AuditRef[];evidence:{ref:AuditRef;quote:string}[];origin:"rules"|"spark";confidence:"high"|"medium"|"low"};
export const loreRef=(e:AuditData["entries"][number]):AuditRef=>({kind:"lore",id:e.id,label:e.name});
export const mapRef=(m:AuditData["maps"][number]):AuditRef=>({kind:"map",id:m.id,label:m.name});
export const chapterRef=(c:AuditData["chapters"][number]):AuditRef=>({kind:"chapter",id:c.id,label:c.title,bookId:c.manuscript_id});
const normalize=(s:string)=>s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
const person=(e:AuditData["entries"][number])=>e.type==="character"||e.type==="ruler";
const validRange=(a:number|null,b:number|null)=>a==null||b==null||a<=b;
const outside=(a:number|null,b:number|null,y:number)=>a!=null&&y<a||b!=null&&y>b;
export const uniq=<T,>(a:T[])=>[...new Set(a)];
export function refsUnique(refs:AuditRef[]){return [...new Map(refs.map(r=>[r.kind+":"+r.id,r])).values()];}
export function scopedAuditData(input:AuditData):AuditData{
 const local=<T extends {project_id:string}>(rows:T[])=>rows.filter(r=>r.project_id===input.projectId);
 return {...input,entries:local(input.entries),relationships:local(input.relationships),maps:local(input.maps),features:local(input.features),chapters:local(input.chapters),books:local(input.books),realms:local(input.realms),eras:local(input.eras),gallery:local(input.gallery),calendars:local(input.calendars??[]),anchors:local(input.anchors??[]),sharedEvents:local(input.sharedEvents??[])};
}
/** Structural problems are separate from interpretive candidates. Never assumes
 * Earth biology, mortality, monogamy, or linear storytelling. */
export function quickWorldAudit(input:AuditData):AuditFinding[]{
 const d=scopedAuditData(input),entries=new Map(d.entries.map(e=>[e.id,e])),maps=new Map(d.maps.map(m=>[m.id,m])),books=new Set(d.books.map(b=>b.id)),realms=new Map(d.realms.map(r=>[r.id,r]));
 const findings:AuditFinding[]=[];
 function add(code:string,area:AuditArea,severity:AuditSeverity,title:string,detail:string,suggestion:string,refs:AuditRef[],key=""){
  const stable=refsUnique(refs);
  findings.push({id:code+":"+stable.map(r=>r.kind+":"+r.id).sort().join(",")+":"+key,area,severity,title,detail,suggestion,refs:stable,evidence:[],origin:"rules",confidence:severity==="conflict"?"high":"medium"});
 }
 const canon=(e:AuditData["entries"][number])=>canonState(e.properties)==="canon";
 const realmIds=d.realms.map(r=>r.id),anchors=d.anchors??[];
 const realmRef=(id:string):AuditRef=>({kind:"realm",id,label:realms.get(id)?.name??"Unavailable realm"});
 // Legacy single-calendar projects retain their existing date checks.
 const convert=(year:number,from:string|null,to:string|null)=>realmIds.length<=1&&(!from||!to)?year:convertRealmYear(year,from,to,realmIds,anchors);
 const checked=new Set<string>();
 for(const id of realmIds){
  if(checked.has(id))continue;
  const axis=chronologyAxis(realmIds,anchors,id);
  for(const linked of axis.transforms.keys())checked.add(linked);
  if(axis.conflicts.length)add("anchor-conflict","Chronology","conflict","Inconsistent temporal anchors","Two or more saved paths through this group of worlds imply different date conversions.","Review the saved anchors before comparing dates.",[...axis.transforms.keys()].map(realmRef));
 }
 for(const s of d.sharedEvents??[]){
  const e=entries.get(s.entry_id);
  if(!e)continue;
  if(!e.realm_id||!realms.has(s.realm_id)||e.realm_id===s.realm_id||e.start_year===null||convert(e.start_year,e.realm_id,s.realm_id)===null)
   add("shared-event","Chronology","review","Shared event cannot be aligned","The source event has no usable date, distinct realm or consistent calendar connection.","Review its world assignment and temporal anchors.",[loreRef(e)],s.realm_id);
 }

 const names=new Map<string,AuditData["entries"]>();
 for(const e of d.entries){
  const ref=[loreRef(e)],severity=canon(e)?"conflict":"review";
  if(person(e)){
   const chronology=readLivingChronology(e.properties);
   if(loreFact(e.properties,LIVING_CHRONOLOGY_KEY)&&!chronology)add("living-chronology-format","Chronology","review","Character chronology cannot be interpreted","The saved age checkpoint or journey records are invalid.","Review Living chronology in the character's Life timeline.",ref);
   if(chronology){
    const schedule=journeySchedule(chronology,realmIds,anchors);
    for(const [i,message] of schedule.errors.entries())add("living-chronology","Chronology","review","Character journey needs review",message,"Review the checkpoint, local dates, journey order and temporal anchors.",ref,String(i));
   }
  }
  if(realmIds.length>1&&e.start_year!==null&&!e.realm_id)add("unassigned-date","Chronology","review","Dated lore has no world","The recorded year has no identified world calendar.","Assign the correct world before comparing dates.",ref);
  if(realmIds.length>1&&e.start_year!==null&&e.realm_id&&realms.has(e.realm_id)&&!calendarForRealm(d.calendars??[],e.realm_id))add("missing-calendar","Chronology","review","Dated world has no configured calendar","The entry has a world but no local calendar has been defined.","Set up its calendar in Timeline.",ref);
  if(!validRange(e.start_year,e.end_year))add("entry-date","Chronology",severity,"Reversed active period",e.start_year+" → "+e.end_year,"Review the start and end years.",ref);
  if(e.realm_id&&!realms.has(e.realm_id))add("realm-link","Lore & canon","conflict","Missing realm link","The entry references a realm unavailable in this project.","Select an existing realm or clear the link.",ref,e.realm_id);
  if(!e.summary?.trim()&&!e.body_text?.trim()&&(!Array.isArray(e.properties)||!e.properties.length))add("empty-lore","Lore & canon","opportunity","Undeveloped lore","No summary, written lore or structured properties are recorded.","Add the details that are useful for your world.",ref);
  const nk=e.type+":"+normalize(e.name);if(canon(e)&&normalize(e.name)){const same=names.get(nk)??[];same.push(e);names.set(nk,same);}
  for(const id of uniq(e.mentions??[]))if(!entries.has(id))add("mention","Lore & canon","conflict","Unavailable lore mention","A saved mention points to an entry unavailable in this project.","Repair or remove the obsolete mention.",ref,id);
  if(e.type==="species")for(const group of readRaces(e.properties))for(const key of groupTraitKeys(group)){
   const issue=groupTraitIssue(e.properties,group,key);
   if(issue)add("population-boundary","Characters & species","review","Population trait needs reconciliation",group.name+" · "+key+": "+issue+". The saved difference is retained but not inherited.","Open Races & subspecies and select permitted values, or explicitly expand the parent species definition.",ref,group.id+":"+key);
  }
  const linked=selectedSpeciesId(e.properties),race=selectedRaceId(e.properties),species=entries.get(linked);
  if(linked&&(!species||species.type!=="species"))add("species","Characters & species","conflict","Invalid species reference","The selected species is missing or not a species entry.","Select the correct species.",ref,linked);
  if(race&&(!species||!readRaces(species.properties).some(r=>r.id===race)))add("race","Characters & species","conflict","Unavailable race or subspecies","The selected race does not belong to the linked species.","Choose a valid race or record a deliberate exception.",[...ref,...(species?[loreRef(species)]:[])],race);
  if(person(e)&&canon(e))for(const k of readKnowledge(e.properties))if(k.learnedYear!=null&&outside(e.start_year,e.end_year,k.learnedYear))add("knowledge-date","Chronology","review","Knowledge outside recorded active period","A personal knowledge record is dated "+k.learnedYear+", outside the recorded active period. This may be intentional.","Review the dates; personal beliefs are not objective canon.",ref,k.id);
  const prep=readPreparation(e.properties);
  if(loreFact(e.properties,PREPARATION_KEY)&&!prep)add("prep-format","Alchemy","review","Preparation cannot be interpreted","Saved preparation data does not match the current structure.","Open Alchemist and review the preparation.",ref);
  if(loreFact(e.properties,INGREDIENT_PROFILE_KEY)&&!readIngredientProfile(e.properties))add("ingredient-format","Alchemy","review","Ingredient profile cannot be interpreted","Saved ingredient data does not match the current structure.","Open the ingredient editor and review the profile.",ref);
  if(prep&&canon(e)){
   const issue=preparationDependencyIssue(d.entries,d.projectId,e.id,prep.ingredientIds);
   if(issue)add("prep-dependency","Alchemy",issue.includes("Circular")?"conflict":"review","Preparation dependency needs review",issue,"Check ingredient links and derived preparations.",ref);
   for(const s of preparationSelections(prep)){const ingredient=entries.get(s.entryId);if(ingredient&&!ingredientSelectionProfile(ingredient.properties,s.partId))add("ingredient-profile","Alchemy","review","Ingredient properties unavailable","The selected ingredient or harvest part has no usable scored profile.","Record the profile or change the ingredient.",[...ref,loreRef(ingredient)],s.entryId+":"+s.partId);}
   if(productSnapshotStatus(e.properties,d.entries,d.projectId,e.id)==="stale")add("stale-product","Alchemy","review","Derived product profile is stale","The saved calculation no longer matches its inputs.","Review and reapprove the calculation in Alchemist.",ref);
  }
  for(const path of galleryLinkedPaths(e.cover_path,e.properties))if(!isWorldArtworkPath(d.projectId,path))add("art-path","Media","conflict","Artwork reference outside project","A linked artwork path is not valid in this world.","Reassign artwork from this project.",ref,path);
 }
 for(const same of names.values())if(same.length>1)add("duplicate-name","Lore & canon","review","Possible duplicate lore identity",same.length+" canonical entries of the same type share a name. They may be distinct.","Review the entries; preserve distinct identities if intentional.",same.map(loreRef));
 for(const r of d.relationships){
  const a=entries.get(r.source_id),b=entries.get(r.target_id),refs=[...(a?[loreRef(a)]:[]),...(b?[loreRef(b)]:[])];
  if(!a||!b){add("relationship-link","Relationships","conflict","Unavailable relationship endpoint","A relationship references unavailable lore.","Repair the relationship.",refs,r.id);continue;}
  if(a.id===b.id)add("self-relationship","Relationships","conflict","Self-referencing relationship","An entry is linked to itself as "+r.rel_type+".","Review the relationship endpoints.",refs,r.id);
  if(!validRange(r.valid_from,r.valid_to))add("relationship-date","Chronology","conflict","Reversed relationship period",r.valid_from+" → "+r.valid_to,"Correct the relationship dates.",refs,r.id);
  if(!canon(a)||!canon(b))continue;
  if(r.rel_type==="capital_of"&&(a.type!=="settlement"||b.type!=="kingdom"))add("capital-type","Relationships","review","Unexpected capital relationship","The source is not a settlement or the target is not a kingdom.","Check the direction and types.",refs,r.id);
  if(r.rel_type==="participated_in"&&b.type==="event"&&person(a)&&b.start_year!=null&&(a.start_year!==null||a.end_year!==null)){
   const start=convert(b.start_year,b.realm_id,a.realm_id),end=convert(b.end_year??b.start_year,b.realm_id,a.realm_id);
   if(start===null||end===null)add("event-axis","Chronology","review","Participation dates cannot be compared","The character and event lack a confirmed common chronology.","Assign calendars or reconcile the temporal anchors; do not compare raw years.",refs,r.id);
   else if((a.end_year!=null&&start>a.end_year)||(a.start_year!=null&&end<a.start_year))add("event-period","Chronology","review","Participation outside active period","The event does not overlap the character's recorded active period after calendar conversion.","Check event dates or explain the unusual participation.",refs,r.id);
  }
 }
 // Iterative DFS detects parentage and containment cycles even in large projects.
 for(const kind of ["parent_of","located_within"]){
  const edges=new Map<string,string[]>();
  for(const r of d.relationships)if(r.rel_type===kind&&r.source_id!==r.target_id&&entries.has(r.source_id)&&entries.has(r.target_id)&&canon(entries.get(r.source_id)!)&&canon(entries.get(r.target_id)!)){const a=edges.get(r.source_id)??[];a.push(r.target_id);edges.set(r.source_id,a);}
  const state=new Map<string,number>(),cycles=new Set<string>();
  for(const root of edges.keys()){
   if(state.has(root))continue;const stack=[{id:root,index:0}];state.set(root,1);
   while(stack.length){const top=stack[stack.length-1]!,next=(edges.get(top.id)??[])[top.index++];
    if(!next){state.set(top.id,2);stack.pop();continue;}
    if(state.get(next)===1){const ids=stack.slice(stack.findIndex(x=>x.id===next)).map(x=>x.id),key=[...ids].sort().join(",");if(!cycles.has(key)){cycles.add(key);add("cycle-"+kind,"Relationships","conflict",kind==="parent_of"?"Circular parentage":"Circular location hierarchy",ids.map(id=>entries.get(id)!.name).join(" → ")+" → "+entries.get(next)!.name,"Correct a link or mark the unusual world rule intentional.",ids.map(id=>loreRef(entries.get(id)!)));}}
    else if(!state.has(next)){state.set(next,1);stack.push({id:next,index:0});}
   }
  }
 }
 for(const e of d.entries){if(!Array.isArray(e.properties))continue;const fields=repeatedLoreFields(e.properties.filter((p):p is {key:string;value:string}=>!!p&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"));if(fields.length)add("duplicate-fields","Lore & canon","review","Repeated saved fields",fields.map(f=>f.key+(f.conflict?" (different values)":" (identical repeats)")).join(", "),"Open Your own fields to review duplicates and remove identical copies. Never merge different facts automatically.",[loreRef(e)]);}
 for(const issue of mapIntegrity(d.maps)){const m=maps.get(issue.mapId)!;add("map-"+issue.code,"Atlas",["cycle","parent"].includes(issue.code)?"conflict":"review","Atlas: "+issue.code.replace(/-/g," "),issue.message,"Review the map's calibration, hierarchy or artwork.",[mapRef(m)]);}
 for(const f of d.features){
  const m=maps.get(f.map_id),e=f.lore_entry_id?entries.get(f.lore_entry_id):undefined,refs=[...(m?[mapRef(m)]:[]),...(e?[loreRef(e)]:[])];
  if(!m||f.lore_entry_id&&!e)add("feature-link","Atlas","conflict","Unavailable map feature link","A feature points to a missing map or lore entry.","Repair the map feature.",refs,f.id);
  if(!validRange(f.valid_from,f.valid_to))add("feature-date","Chronology","conflict","Reversed map feature dates","The feature ends before it starts.","Correct the dates on the Atlas feature.",refs,f.id);
 }
 for(const conflict of locationConflicts(d.features,d.maps,new Map(d.entries.filter(e=>canon(e)&&!e.is_secret).map(e=>[e.id,e.type])))){
  const e=entries.get(conflict.a.lore_entry_id!),a=maps.get(conflict.a.map_id),b=maps.get(conflict.b.map_id);if(e&&a&&b)add("mapped-location-overlap","Atlas","review","Overlapping mapped locations",conflict.reason,"Inspect the two saved placements. Preserve historical versions and confirm which position is intended.",[loreRef(e),mapRef(a),mapRef(b)],conflict.a.id+":"+conflict.b.id);
 }
 for(const e of d.eras)if(!validRange(e.start_year,e.end_year))add("era-date","Chronology","conflict","Reversed era dates",e.start_year+" → "+e.end_year,"Review the era in Timeline.",[{kind:"era",id:e.id,label:e.name}]);
 for(const c of d.chapters){
  const refs=[chapterRef(c)];
  const locationRealm=c.year_realm_id??(c.location_id?entries.get(c.location_id)?.realm_id??null:null);
  if(!books.has(c.manuscript_id))add("chapter-book","Writing","conflict","Unavailable manuscript","The chapter has no matching manuscript.","Repair the manuscript link.",refs,c.manuscript_id);
  for(const [role,id] of [["POV",c.pov_character_id],["Location",c.location_id]] as const){if(!id)continue;const e=entries.get(id);if(!e)add("chapter-link","Writing","conflict",role+" link unavailable","The chapter links to unavailable lore.","Select the correct entry.",refs,id);
   else if(role==="POV"&&!person(e))add("chapter-pov-type","Writing","review","Unexpected POV type","The selected POV is not a character or ruler.","Confirm that this point of view is intended.",[...refs,loreRef(e)]);
   else if(c.year!=null&&canon(e)&&(e.start_year!==null||e.end_year!==null)){
    const localYear=convert(c.year,locationRealm,e.realm_id);
    if(localYear===null)add("chapter-axis","Chronology","review","Chapter date needs a calendar","The chapter calendar and saved anchors do not establish a comparable date for this linked entry.","Review the chapter's calendar and temporal anchors before judging its active period.",[...refs,loreRef(e)],role);
    else if(outside(e.start_year,e.end_year,localYear))add("chapter-period","Writing","review",role+" outside recorded active period","The chapter year, interpreted in the selected or setting calendar, falls outside the linked entry's recorded active period.","Confirm the chapter calendar; flashbacks, ghosts and unusual world rules may be deliberate.",[...refs,loreRef(e)],role);
   }
  }
  for(const plan of readJourneyPlans(c.journey_plan)){
   const actor=entries.get(plan.characterId),from=entries.get(plan.fromId),to=entries.get(plan.toId);
   if(!actor||!from||!to)add("journey-reference","Writing","conflict","Unavailable journey plan reference","A saved chapter journey refers to missing character or place lore.","Review the chapter journey plan.",refs,plan.id);
  }
  for(const id of uniq(c.mentions??[]))if(!entries.has(id))add("chapter-mention","Writing","conflict","Unavailable chapter mention","A saved mention points to unavailable lore.","Repair or remove the obsolete mention.",refs,id);
 }
 for(const r of d.realms)if(r.parent_realm_id&&!realms.has(r.parent_realm_id))add("realm-parent","Lore & canon","conflict","Unavailable parent realm","The realm points to a missing parent.","Review realm hierarchy.",[{kind:"realm",id:r.id,label:r.name}]);
 for(const g of d.gallery)if(!entries.has(g.lore_entry_id)||!isWorldArtworkPath(d.projectId,g.storage_path))add("gallery-link","Media","conflict","Invalid gallery reference","Artwork is linked to unavailable lore or an invalid project path.","Review the original gallery.",entries.has(g.lore_entry_id)?[loreRef(entries.get(g.lore_entry_id)!)]:[],g.id);
 const rank={conflict:0,review:1,opportunity:2};
 return findings.sort((a,b)=>rank[a.severity]-rank[b.severity]||a.area.localeCompare(b.area)||a.id.localeCompare(b.id));
}
export function auditCounts(d:AuditData){return {lore:d.entries.length,relationships:d.relationships.length,maps:d.maps.length,features:d.features.length,chapters:d.chapters.length,books:d.books.length,realms:d.realms.length,eras:d.eras.length,media:d.gallery.length};}
