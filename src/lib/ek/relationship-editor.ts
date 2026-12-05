import {REL_TYPES} from "./lore-types";
import type {Edge} from "./graph";
import {TYPED_RELATIONSHIPS} from "./relationship-semantics";

export type RelationshipScope="all"|"family"|"other";
export type RelativeRelationshipChoice={key:string;type:string;incoming:boolean;label:string};
const FAMILY_TYPES=new Set(["parent_of","adoptive_parent_of","sibling_of","half_sibling_of","married_to","formerly_married_to","betrothed_to","guardian_of","lover_of","descended_from"]);
export function relationshipInScope(type:string,scope:RelationshipScope){
 return scope==="all"||(scope==="family"?FAMILY_TYPES.has(type):!FAMILY_TYPES.has(type));
}
export function isSymmetricRelationship(type:string){
 const definition=REL_TYPES.find(r=>r.key===type);
 return !!definition&&definition.label===definition.inverse;
}
/** Choose a relationship from this entry's perspective. */
export function relativeRelationshipChoices(scope:RelationshipScope):RelativeRelationshipChoice[]{
 return REL_TYPES.filter(r=>relationshipInScope(r.key,scope)).flatMap(r=>[
  {key:r.key+":out",type:r.key,incoming:false,label:r.label},
  ...(isSymmetricRelationship(r.key)?[]:[{key:r.key+":in",type:r.key,incoming:true,label:r.inverse}]),
 ]).sort((a,b)=>a.label.localeCompare(b.label));
}
export function relationshipYears(from:string,to:string){
 function parse(value:string){
  if(!value.trim())return null;
  if(!/^-?\d+$/.test(value.trim()))throw new Error("Use a whole world year.");
  const year=Number(value);
  if(!Number.isSafeInteger(year)||year< -2147483648||year>2147483647)throw new Error("World year is outside the supported range.");
  return year;
 }
 const valid_from=parse(from),valid_to=parse(to);
 if(valid_from!==null&&valid_to!==null&&valid_from>valid_to)throw new Error("The end year must not be earlier than the start year.");
 return {valid_from,valid_to};
}
export function relativeRelationshipDraft(entryId:string,otherId:string,choice:RelativeRelationshipChoice,from="",to=""):Edge{
 if(!entryId||!otherId||entryId===otherId)throw new Error("Choose another lore entry.");
 return {source_id:choice.incoming?otherId:entryId,target_id:choice.incoming?entryId:otherId,rel_type:choice.type,...relationshipYears(from,to)};
}
/** A genuinely symmetric relationship is the same link in either direction. */
export function equivalentRelationship<T extends Edge>(existing:readonly T[],draft:Edge):T|undefined{
 return existing.find(r=>r.rel_type===draft.rel_type&&(
  r.source_id===draft.source_id&&r.target_id===draft.target_id||
  isSymmetricRelationship(draft.rel_type)&&r.source_id===draft.target_id&&r.target_id===draft.source_id
 ));
}

/** Intersect typed endpoints with the current linked-field shortcut. */
export function relationshipTargetTypes(choice:RelativeRelationshipChoice,subjectType:string|undefined,requested?:readonly string[]):readonly string[]|undefined{
 const spec=TYPED_RELATIONSHIPS[choice.type];
 if(!spec)return requested;
 const source=choice.incoming?spec.target:spec.source;
 const target=choice.incoming?spec.source:spec.target;
 if(!subjectType||!source.includes(subjectType))return [];
 return requested?requested.filter(t=>target.includes(t)):target;
}
