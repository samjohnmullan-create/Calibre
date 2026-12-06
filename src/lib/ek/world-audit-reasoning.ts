import {z} from "zod";
import {calendarForRealm,chronologyAxis} from "./chronology";
import {formatSpan} from "./calendar";
import {canonState} from "./canon-status";
import {selectedSpeciesId} from "./visual-lore";
import {readPreparation} from "./natural-forge";
import {scopedAuditData,loreRef,mapRef,chapterRef,uniq,refsUnique,AUDIT_AREAS,type AuditData,type AuditFinding,type AuditRef} from "./world-audit";

export type AuditMode="deep"|"continuity";
export type AuditSource={id:string;ref:AuditRef;text:string;related:string[];canon:string};
export type AuditUnit={id:string;sourceId:string;ref:AuditRef;part:number;parts:number;text:string;canon:string};
export type AuditBatch={index:number;units:AuditUnit[];context:AuditUnit[];catalog:{id:string;label:string;kind:string;canon:string}[];catalogOmitted:number};
export const AUDIT_BATCH_CHARS=18000;
const UNIT_CHARS=7000,CONTEXT_CHARS=12000,CATALOG_CHARS=8000;
const line=(name:string,value:unknown)=>name+": "+(typeof value==="string"?value:JSON.stringify(value??null));

export function auditSources(input:AuditData,mode:AuditMode,includeSecret:boolean):AuditSource[]{
 const d=scopedAuditData(input),secretIds=new Set(d.entries.filter(e=>e.is_secret).map(e=>e.id)),secretMaps=new Set(d.maps.filter(m=>m.lore_entry_id&&secretIds.has(m.lore_entry_id)).map(m=>m.id));
 const entries=d.entries.filter(e=>includeSecret||!e.is_secret),byId=new Map(entries.map(e=>[e.id,e]));
 const sources:AuditSource[]=[];
 const realmIds=d.realms.map(r=>r.id),anchors=d.anchors??[],realmNames=new Map(d.realms.map(r=>[r.id,r.name]));
 const calFor=(id:string|null)=>calendarForRealm(d.calendars??[],id);
 const dateContext=(realm:string|null,start:number|null,end:number|null)=>({realm:realm?realmNames.get(realm)??"Unavailable realm":"Unassigned",realm_id:realm,calendar:calFor(realm)?.name??"Unknown",local:start===null?null:formatSpan(start,end,calFor(realm)),coordinates:[start,end]});
 const loreKey=(id:string)=>"lore:"+id;
 const safeRefs=(ids:(string|null|undefined)[])=>ids.filter((id):id is string=>!!id&&(includeSecret||!secretIds.has(id))).map(loreKey);
 const push=(ref:AuditRef,text:string,related:string[]=[],canon="context")=>sources.push({id:ref.kind+":"+ref.id,ref,text,related:uniq(related).sort(),canon});
 const connections=new Map<string,string[]>();
 for(const r of d.relationships){
  if(!byId.has(r.source_id)||!byId.has(r.target_id))continue;
  for(const [a,b] of [[r.source_id,r.target_id],[r.target_id,r.source_id]]){const old=connections.get(a)??[];old.push(loreKey(b),"relationship:"+r.id);connections.set(a,old);}
 }
 for(const e of entries){
  // Private memory and attitude fields are omitted from ordinary reviews; even when included
  // the prompt treats them as personal accounts, never objective canon.
  const props=Array.isArray(e.properties)?e.properties.filter(p=>{
   if(!p||typeof p!=="object"||Array.isArray(p))return false;
   const key=String(p.key??"");
   if(/^(Token image|Token style|Figure image|Clothing image|Banner image|_identity_(face|body|profile|back))$/.test(key))return false;
   return includeSecret||!(/memory|memories|attitude/i.test(key)&&key.startsWith("_"))&&!JSON.stringify(p).includes('"private":true')&&!JSON.stringify(p).includes('"excludeFromSpark":true');
  }):[];
  push(loreRef(e),[line("Name",e.name),line("Type",e.type),line("Canon status",canonState(e.properties)),line("Recorded active period (local calendar)",dateContext(e.realm_id,e.start_year,e.end_year)),line("Shared event worlds",(d.sharedEvents??[]).filter(s=>s.entry_id===e.id).map(s=>realmNames.get(s.realm_id)??"Unavailable")),line("Summary",e.summary??""),line("Properties (personal claims are not objective canon)",props),line("Authored lore",e.body_text??"")].join("\n"),[...safeRefs([...(e.mentions??[]),selectedSpeciesId(e.properties),...(readPreparation(e.properties)?.ingredientIds??[])]),...(connections.get(e.id)??[]),...(e.realm_id?["realm:"+e.realm_id]:[])],canonState(e.properties));
 }
 for(const c of d.chapters){
  if(!includeSecret&&[c.pov_character_id,c.location_id,...(c.mentions??[])].some(id=>id&&secretIds.has(id)))continue;
  push(chapterRef(c),[line("Chapter",c.title),line(c.year_realm_id?"Recorded chapter year (selected calendar)":"Recorded chapter year (location calendar candidate, verify)",dateContext(c.year_realm_id??(c.location_id?byId.get(c.location_id)?.realm_id??null:null),c.year,null)),line("Summary",c.summary??""),line("Recap",c.recap??""),line("Saved manuscript prose",c.content_text)].join("\n"),["book:"+c.manuscript_id,...safeRefs([c.pov_character_id,c.location_id,...(c.mentions??[])])],"manuscript (may contain viewpoint, invention or non-linear narrative)");
 }
 for(const b of d.books)push({kind:"book",id:b.id,label:b.title},[line("Manuscript",b.title),line("Synopsis",b.synopsis??"")].join("\n"),[],"manuscript");
 for(const r of d.relationships){
  if(!byId.has(r.source_id)||!byId.has(r.target_id))continue;
  const a=byId.get(r.source_id)!,b=byId.get(r.target_id)!;
  push({kind:"relationship",id:r.id,label:a.name+" · "+r.rel_type+" · "+b.name,entryId:a.id},[line("Source",a.name),line("Relationship",r.rel_type),line("Target",b.name),line("Dates",[r.valid_from,r.valid_to]),line("Notes",r.notes??"")].join("\n"),[loreKey(a.id),loreKey(b.id)],canonState(a.properties)==="canon"&&canonState(b.properties)==="canon"?"canon-linked":"non-canon-linked");
 }
 if(mode==="deep"){
  for(const m of d.maps){if(!includeSecret&&secretMaps.has(m.id))continue;push(mapRef(m),[line("Map",m.name),line("Description",m.description??""),line("Width km",m.span_km),line("Calibration",m.calibration_status),line("Coverage",m.coverage),line("Transform",m.transform)].join("\n"),[...safeRefs([m.lore_entry_id]),...(m.parent_map_id&&(includeSecret||!secretMaps.has(m.parent_map_id))?["map:"+m.parent_map_id]:[]),...(m.realm_id?["realm:"+m.realm_id]:[])],"mapped context");}
  for(const f of d.features){if(!includeSecret&&(f.is_secret||secretMaps.has(f.map_id)||!!f.lore_entry_id&&secretIds.has(f.lore_entry_id)))continue;push({kind:"feature",id:f.id,label:f.label??f.kind,mapId:f.map_id},[line("Feature",f.label??f.kind),line("Kind",f.kind),line("Dates",[f.valid_from,f.valid_to]),line("Note",f.note??""),line("Geometry",f.geometry)].join("\n"),["map:"+f.map_id,...safeRefs([f.lore_entry_id])],"mapped context");}


  for(const g of d.gallery){if(!byId.has(g.lore_entry_id))continue;const e=byId.get(g.lore_entry_id)!;push({kind:"media",id:g.id,label:e.name+" · artwork",entryId:e.id},line("Saved artwork caption",g.caption),[loreKey(e.id)],"media metadata only");}
 }
 // Calendar/anchor sources are included in continuity and deep reviews.
 for(const r of d.realms){
  const axis=chronologyAxis(realmIds,anchors,r.id),calendar=calFor(r.id);
  const related=anchors.filter(a=>a.left_realm_id===r.id||a.right_realm_id===r.id).map(a=>"realm:"+(a.left_realm_id===r.id?a.right_realm_id:a.left_realm_id));
  const pairs=anchors.filter(a=>a.left_realm_id===r.id||a.right_realm_id===r.id).map(a=>({left:realmNames.get(a.left_realm_id),right:realmNames.get(a.right_realm_id),leftYear:a.left_year,rightYear:a.right_year,rate:a.right_years_per_left_year}));
  push({kind:"realm",id:r.id,label:r.name},[line("Realm",r.name),line("Kind",r.kind),line("Description",r.description??""),line("Default calendar",calendar??null),line("Saved temporal anchors (local coordinate pairs, right years per left year)",pairs),line("Alignment status",axis.conflicts.length?"Conflicting paths; do not convert across worlds":"Connected calendars only; unconnected worlds are independent")].join("\n"),[...related,...(r.parent_realm_id?["realm:"+r.parent_realm_id]:[])]);
 }
 for(const e of d.eras){
  const cal=(d.calendars??[]).find(c=>c.id===e.calendar_id);
  push({kind:"era",id:e.id,label:e.name},[line("Era",e.name),line("Dates",dateContext(cal?.realm_id??null,e.start_year,e.end_year)),line("Description",e.description??"")].join("\n"),cal?.realm_id?["realm:"+cal.realm_id]:[]);
 }
 // Connect every chapter to its book, its neighbours, and related lore, and make
 // relationships bidirectional for context retrieval. All selected sources remain primary.
 const bySource=new Map(sources.map(s=>[s.id,s]));
 for(const s of sources){for(const id of s.related){const target=bySource.get(id);if(target&&!target.related.includes(s.id))target.related.push(s.id);}}
 for(const s of sources)s.related=uniq(s.related.filter(id=>bySource.has(id))).sort();
 return sources.sort((a,b)=>a.id.localeCompare(b.id));
}

export function auditBatches(sources:readonly AuditSource[]):AuditBatch[]{
 const units:AuditUnit[]=[];
 // Every selected source is covered by contiguous excerpts, not just opening/closing paragraphs.
 for(const s of sources){
  const chars=Array.from(s.text),count=Math.max(1,Math.ceil(chars.length/UNIT_CHARS));
  for(let part=0;part<count;part++)units.push({id:s.id+":"+part,sourceId:s.id,ref:s.ref,part:part+1,parts:count,text:chars.slice(part*UNIT_CHARS,(part+1)*UNIT_CHARS).join(""),canon:s.canon});
 }
 const bySource=new Map<string,AuditUnit[]>(),byId=new Map(sources.map(s=>[s.id,s]));
 for(const u of units){const list=bySource.get(u.sourceId)??[];list.push(u);bySource.set(u.sourceId,list);}
 const groups:AuditUnit[][]=[];let group:AuditUnit[]=[],size=0;
 for(const u of units){const n=u.text.length+u.ref.label.length+250;if(group.length&&(size+n>AUDIT_BATCH_CHARS||group.length>=12)){groups.push(group);group=[];size=0;}group.push(u);size+=n;}if(group.length)groups.push(group);
 return groups.map((primary,index)=>{
  const primaryIds=new Set(primary.map(u=>u.id)),primarySources=uniq(primary.map(u=>u.sourceId));
  const related=uniq([...primarySources,...primary.flatMap(u=>byId.get(u.sourceId)?.related??[])]);
  // Same-source neighbouring excerpts and direct relationships take priority.
  const candidates=related.flatMap(id=>bySource.get(id)??[]).filter(u=>!primaryIds.has(u.id)).sort((a,b)=>{
   const distance=(u:AuditUnit)=>Math.min(...primary.filter(p=>p.sourceId===u.sourceId).map(p=>Math.abs(p.part-u.part)),1000);
   return distance(a)-distance(b);
  });
  const context:AuditUnit[]=[];let used=0;
  for(const u of candidates){if(used+u.text.length+250>CONTEXT_CHARS)continue;context.push(u);used+=u.text.length+250;}
  // For otherwise disconnected but small worlds, include other saved source excerpts
  // if there is capacity; catalog names alone are never treated as evidence.
  const contextIds=new Set(context.map(u=>u.id));
  for(const u of units){if(primaryIds.has(u.id)||contextIds.has(u.id)||used+u.text.length+250>CONTEXT_CHARS)continue;context.push(u);used+=u.text.length+250;}
  const catalog:AuditBatch["catalog"]=[];let n=0;const relatedSet=new Set(related);
  const ordered=[...sources].sort((a,b)=>Number(relatedSet.has(b.id))-Number(relatedSet.has(a.id))||a.id.localeCompare(b.id));
  for(const s of ordered){const item={id:s.id,label:s.ref.label,kind:s.ref.kind,canon:s.canon},length=JSON.stringify(item).length;if(n+length>CATALOG_CHARS)continue;catalog.push(item);n+=length;}
  return {index,units:primary,context,catalog,catalogOmitted:sources.length-catalog.length};
 });
}
export const auditAnswerSchema=z.object({findings:z.array(z.object({area:z.enum(AUDIT_AREAS),severity:z.enum(["conflict","review","opportunity"]),title:z.string().min(1).max(200),detail:z.string().min(1).max(1000),suggestion:z.string().max(700),confidence:z.enum(["high","medium","low"]),evidence:z.array(z.object({unitId:z.string().max(150),quote:z.string().min(4).max(320)})).min(1).max(4)})).max(16)});
export function verifyAuditFindings(output:z.infer<typeof auditAnswerSchema>,batch:AuditBatch):AuditFinding[]{
 const units=new Map([...batch.units,...batch.context].map(u=>[u.id,u])),primary=new Set(batch.units.map(u=>u.id));
 return output.findings.flatMap(f=>{
  if(!f.evidence.some(e=>primary.has(e.unitId)))return [];
  const evidence=f.evidence.flatMap(e=>{const u=units.get(e.unitId);return u&&e.quote.trim().length>=4&&u.text.includes(e.quote)?[{ref:u.ref,quote:e.quote}]:[];});
  if(evidence.length!==f.evidence.length)return [];
  const refs=refsUnique(evidence.map(e=>e.ref));
  if(f.severity==="conflict"&&refs.length<2)return [];
  return [{id:"spark:"+f.area+":"+f.title+":"+refs.map(r=>r.kind+":"+r.id).sort().join(","),area:f.area,severity:f.severity==="conflict"?"review" as const:f.severity,title:f.title,detail:f.detail,suggestion:f.suggestion,confidence:f.confidence,evidence,refs,origin:"spark" as const}];
 });
}

export type AuditVersion={id:string;version:string};
export type AuditBatchInfo={index:number;units:number;sourceIds:string[];labels:string[];contextUnits:number;catalogOmitted:number};
export function changedAuditBatches(batches:readonly AuditBatchInfo[],versions:readonly AuditVersion[],previous?:readonly AuditVersion[]){
 if(!previous)return batches.map(b=>b.index);
 const before=new Map(previous.map(v=>[v.id,v.version])),after=new Set(versions.map(v=>v.id));
 // Deleted context may affect any source; force a new full baseline rather than falsely clearing it.
 if(previous.some(v=>!after.has(v.id)))return batches.map(b=>b.index);
 const changed=new Set(versions.filter(v=>before.get(v.id)!==v.version).map(v=>v.id));
 return batches.filter(b=>b.sourceIds.some(id=>changed.has(id))).map(b=>b.index);
}
