import type {Property} from "./api";

export const MARKINGS_KEY="_anatomical_markings";
export const MARKING_TYPES=["Scar","Tattoo","Birthmark","Natural marking","Piercing","Brand","Other"] as const;
export const MARKING_REGIONS=["Head","Face","Neck","Shoulder","Upper arm","Forearm","Hand","Chest","Abdomen","Back","Hip","Thigh","Knee","Lower leg","Foot","Tail","Wing","Other"] as const;
export const MARKING_SIDES=["Left","Right","Centre","Both","Not applicable"] as const;
export type AnatomicalMarking={id:string;type:string;region:string;side:string;location:string;shape:string;dimensions:string;orientation:string;colour:string;texture:string;notes:string;referencePath:string;locked:boolean};
const textKeys=["type","region","side","location","shape","dimensions","orientation","colour","texture","notes","referencePath"] as const;
export function readMarkings(properties:unknown):AnatomicalMarking[]{
 try{
 const raw=Array.isArray(properties)?properties.find(p=>p?.key===MARKINGS_KEY)?.value:undefined;
 const parsed=JSON.parse(raw??"[]");if(!Array.isArray(parsed))return [];
 const seen=new Set<string>();
 return parsed.flatMap(v=>{
 if(!v||typeof v.id!=="string"||!v.id||seen.has(v.id))return [];
 seen.add(v.id);
 const fields=Object.fromEntries(textKeys.map(k=>[k,typeof v[k]==="string"?v[k]:""]));
 return [{id:v.id,...fields,locked:v.locked===true} as AnatomicalMarking];
 });
 }catch{return [];}
}
export function writeMarkings(properties:Property[],markings:AnatomicalMarking[]):Property[]{
 return [...properties.filter(p=>p.key!==MARKINGS_KEY),...(markings.length?[{key:MARKINGS_KEY,value:JSON.stringify(markings)}]:[])];
}
export function emptyMarking(id:string):AnatomicalMarking{
 return {id,type:"Scar",region:"Face",side:"Left",location:"",shape:"",dimensions:"",orientation:"",colour:"",texture:"",notes:"",referencePath:"",locked:false};
}
export function upsertMarking(properties:Property[],mark:AnatomicalMarking):Property[]{
 const existing=readMarkings(properties),current=existing.find(m=>m.id===mark.id);
 if(current?.locked)throw new Error("Unlock this marking before editing.");
 if(!mark.type.trim()||!mark.region.trim())throw new Error("Specify a marking type and body region.");
 return writeMarkings(properties,current?existing.map(m=>m.id===mark.id?mark:m):[...existing,mark]);
}
export function toggleMarkingLock(properties:Property[],id:string):Property[]{
 return writeMarkings(properties,readMarkings(properties).map(m=>m.id===id?{...m,locked:!m.locked}:m));
}
export function deleteMarking(properties:Property[],id:string):Property[]{
 if(readMarkings(properties).some(m=>m.id===id&&m.locked))throw new Error("Unlock this marking before removing it.");
 return writeMarkings(properties,readMarkings(properties).filter(m=>m.id!==id));
}
export function detachMarkingReferences(properties:Property[],paths:readonly string[]):Property[]{
 const marks=readMarkings(properties);
 if(!marks.some(m=>paths.includes(m.referencePath)))return properties;
 return writeMarkings(properties,marks.map(m=>paths.includes(m.referencePath)?{...m,referencePath:""}:m));
}
/** Never send private file paths or internal ids as textual model context. */
export function markingsForPrompt(properties:unknown){
 return readMarkings(properties).map(({id,referencePath,...mark})=>mark);
}
