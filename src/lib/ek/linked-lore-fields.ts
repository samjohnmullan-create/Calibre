import type {Property} from "./api";
import type {Edge} from "./graph";
import {relLabel} from "./lore-types";

type LinkRule={type:string;incoming:boolean};
export type LinkedField={key:string;label:string;description:string;rules:readonly LinkRule[];note?:boolean};
const rule=(type:string,incoming=false):LinkRule=>({type,incoming});
const people:readonly LinkedField[]=[
 {key:"Home",label:"Residence",description:"Where this person lives. Birthplace is a separate connection.",rules:[rule("resides_in")],note:true},
 {key:"Birthplace",label:"Birthplace",description:"Where this person was born.",rules:[rule("born_in")],note:true},
 {key:"Allegiance",label:"Affiliations & allegiance",description:"Membership, service and sworn loyalty are distinct relationships.",rules:[rule("member_of"),rule("serves"),rule("sworn_to")],note:true},
 {key:"Possessions",label:"Owned objects & places",description:"Recorded ownership, not necessarily items carried or used in a scene.",rules:[rule("owns")]},
];
const definitions:Record<string,readonly LinkedField[]>={
 character:people,
 ruler:[...people,{key:"Realm",label:"Realms ruled",description:"Places or organisations this ruler governs.",rules:[rule("rules")],note:true}],
 kingdom:[{key:"Rulers",label:"Rulers",description:"People recorded as ruling this kingdom; dates distinguish reigns.",rules:[rule("rules",true)]}],
 territory:[
  {key:"Controlled by",label:"Controllers",description:"Parties with recorded control of this territory.",rules:[rule("controls",true)],note:true},
  {key:"Claimants",label:"Claimants",description:"Parties claiming this territory, whether or not they control it.",rules:[rule("claims",true)],note:true},
 ],
 artefact:[{key:"Owner",label:"Owners",description:"Recorded ownership, separate from physical whereabouts and attunement.",rules:[rule("owns",true)],note:true}],
 instrument:[{key:"Owner",label:"Owners",description:"Recorded ownership of this instrument.",rules:[rule("owns",true)],note:true}],
 event:[{key:"Location",label:"Event locations",description:"Places at which this event occurred.",rules:[rule("occurred_at")],note:true}],
 road:[{key:"Endpoints",label:"Connected places",description:"Existing lore places reached by this route.",rules:[rule("connects")]}],
 settlement:[{key:"Connected routes",label:"Connected routes",description:"Roads and other routes connected to this settlement.",rules:[rule("connects",true)],note:true}],
};
export function linkedFieldDefinitions(type:string){return definitions[type]??[];}
export type LinkedEntry={id:string;project_id:string;name:string;is_secret:boolean};
export type LinkedEdge=Edge&{id:string;project_id:string};
export type LinkedFact={field:LinkedField;note:string;links:{edge:LinkedEdge;entry:LinkedEntry;label:string}[]};
export function resolveLinkedFacts(type:string,entryId:string,projectId:string,properties:readonly Property[],entries:readonly LinkedEntry[],edges:readonly LinkedEdge[],allowSecret=false):LinkedFact[]{
 const byId=new Map(entries.filter(e=>e.project_id===projectId&&(allowSecret||!e.is_secret)).map(e=>[e.id,e]));
 return linkedFieldDefinitions(type).map(field=>{
  const links=edges.flatMap(edge=>{
   if(edge.project_id!==projectId||edge.source_id===edge.target_id)return [];
   const incoming=edge.target_id===entryId;
   if(!incoming&&edge.source_id!==entryId)return [];
   if(!field.rules.some(r=>r.type===edge.rel_type&&r.incoming===incoming))return [];
   const entry=byId.get(incoming?edge.source_id:edge.target_id);
   return entry?[{edge,entry,label:relLabel(edge.rel_type,incoming)}]:[];
  }).sort((a,b)=>(a.edge.valid_from??-Infinity)-(b.edge.valid_from??-Infinity)||a.entry.name.localeCompare(b.entry.name));
  return {field,note:properties.find(p=>p.key===field.key)?.value??"",links};
 });
}
export function linkedFactYears(edge:Edge){
 return edge.valid_from==null&&edge.valid_to==null?"":(edge.valid_from??"…")+"–"+(edge.valid_to??"…");
}
/** View-only projection for the at-a-glance strip. Never save projected names
 * to lore or supply them to generation in place of actual relationships. */
export function linkedDossierProperties(properties:readonly Property[],facts:readonly LinkedFact[]):Property[]{
 const resolved=facts.filter(f=>f.links.length);
 const keys=new Set(resolved.map(f=>f.field.key));
 return [...properties.filter(p=>!keys.has(p.key)),...resolved.map(f=>({
  key:f.field.key,value:[...new Set(f.links.map(l=>l.entry.name+(linkedFactYears(l.edge)?" ("+linkedFactYears(l.edge)+")":"")))].join(", ")
 }))];
}
export function linkedChoiceKey(rule:LinkRule){return rule.type+":"+(rule.incoming?"in":"out");}
