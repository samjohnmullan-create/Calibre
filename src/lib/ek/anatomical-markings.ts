import type {Property} from "./api";
import {readVisualDNALocks} from "./visual-dna";

export const MARKINGS_KEY="_anatomical_markings";
export const MARKING_TYPES=["Scar","Tattoo","Birthmark","Natural marking","Piercing","Brand","Injury","Limb loss","Prosthetic","Healing","Transformation","Other"] as const;
export const MARKING_REGIONS=["Head","Face","Neck","Shoulder","Upper arm","Forearm","Hand","Chest","Abdomen","Back","Hip","Thigh","Knee","Lower leg","Foot","Tail","Wing","Other"] as const;
export const MARKING_SIDES=["Left","Right","Centre","Both","Not applicable"] as const;
export const MARKING_VIEWS=["Front","Rear","Left profile","Right profile","Other"] as const;
export type MarkingView=typeof MARKING_VIEWS[number];
export type MarkingPlacement={view:MarkingView;path:string;x:number;y:number};
export function validPlacement(value:unknown):MarkingPlacement|undefined{
 if(!value||typeof value!=="object")return undefined;
 const v=value as Partial<MarkingPlacement>;
 if(!MARKING_VIEWS.includes(v.view as MarkingView)||typeof v.path!=="string"||!v.path||typeof v.x!=="number"||typeof v.y!=="number"||!Number.isFinite(v.x)||!Number.isFinite(v.y)||v.x<0||v.x>1||v.y<0||v.y>1)return undefined;
 return {view:v.view as MarkingView,path:v.path,x:v.x,y:v.y};
}
export function normalizedPlacement(view:MarkingView,path:string,x:number,y:number,width:number,height:number):MarkingPlacement|undefined{
 if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)return undefined;
 return validPlacement({view,path,x:Math.round(Math.max(0,Math.min(1,x/width))*10000)/10000,y:Math.round(Math.max(0,Math.min(1,y/height))*10000)/10000});
}
export type AnatomicalMarking={id:string;type:string;region:string;side:string;location:string;shape:string;dimensions:string;orientation:string;colour:string;texture:string;notes:string;referencePath:string;locked:boolean;placement?:MarkingPlacement;fromAge?:number;untilAge?:number};
const validAge=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1000000;
export function markingAgeRangeValid(mark:Pick<AnatomicalMarking,"fromAge"|"untilAge">):boolean{
 return (mark.fromAge===undefined||validAge(mark.fromAge))&&(mark.untilAge===undefined||validAge(mark.untilAge))&&(mark.fromAge===undefined||mark.untilAge===undefined||mark.fromAge<mark.untilAge);
}
export function markingAtAge(mark:AnatomicalMarking,age:number|undefined):boolean{
 if(mark.fromAge===undefined&&mark.untilAge===undefined)return true;
 return validAge(age)&&(mark.fromAge===undefined||age>=mark.fromAge)&&(mark.untilAge===undefined||age<mark.untilAge);
}
/** Only a plain, explicit numerical age qualifies; do not guess from a range, narrative or species lifespan. */
export function canonicalMarkingAge(properties:unknown):number|undefined{
 const lock=readVisualDNALocks(properties).find(p=>p.key.trim().toLowerCase()==="age");
 const fact=Array.isArray(properties)?properties.find(p=>p?.key?.trim().toLowerCase()==="age"):undefined;
 const value=lock?.value??fact?.value;
 if(typeof value!=="string"||!/^\s*\d+(?:\.\d+)?\s*(?:years?|yrs?)?\s*$/i.test(value))return undefined;
 const age=Number.parseFloat(value);return validAge(age)?age:undefined;
}
export function markingAgeLabel(mark:AnatomicalMarking):string{
 if(mark.fromAge===undefined&&mark.untilAge===undefined)return "Undated · all life stages";
 return (mark.fromAge===undefined?"From earliest age":"From age "+mark.fromAge)+(mark.untilAge===undefined?" onward":" until age "+mark.untilAge+" (exclusive)");
}
export function anatomyAtAge(properties:unknown,age:number|undefined=canonicalMarkingAge(properties)){
 const all=readMarkings(properties);
 return {active:all.filter(m=>markingAtAge(m,age)),inactive:all.filter(m=>!markingAtAge(m,age)),age};
}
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
 const placement=validPlacement(v.placement);
 if(!markingAgeRangeValid(v))return [];
 return [{id:v.id,...fields,locked:v.locked===true,...(placement?{placement}:{}),...(v.fromAge===undefined?{}:{fromAge:v.fromAge}),...(v.untilAge===undefined?{}:{untilAge:v.untilAge})} as AnatomicalMarking];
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
 if(!markingAgeRangeValid(mark))throw new Error("Enter valid ages; the end age must be later than the start age.");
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
 if(!marks.some(m=>paths.includes(m.referencePath)||m.placement&&paths.includes(m.placement.path)))return properties;
 return writeMarkings(properties,marks.map(m=>({...m,referencePath:paths.includes(m.referencePath)?"":m.referencePath,placement:m.placement&&paths.includes(m.placement.path)?undefined:m.placement})));
}
/** Never send private file paths or internal ids as textual model context. */
export function markingsForPrompt(properties:unknown){
 return anatomyAtAge(properties).active.map(({id,referencePath,placement,fromAge,untilAge,...mark})=>({...mark,...(placement?{placementView:placement.view}: {})}));
}

/** Historical exclusion is explicit so current photos or prose cannot reintroduce future scars.
 * No private paths, internal IDs or inactive graphic detail are sent to Spark. */
export function historicalAnatomyDirection(properties:unknown,age:number):string{
 const {active,inactive}=anatomyAtAge(properties,age);
 const timed=active.filter(m=>m.fromAge!==undefined||m.untilAge!==undefined);
 if(!timed.length&&!inactive.length)return "";
 const describe=({type,region,side,location}:AnatomicalMarking)=>({type,region,side,location});
 return ["HISTORICAL ANATOMY · age "+age,
 "Active dated changes: "+JSON.stringify(timed.map(describe)),
 "Inactive changes: "+JSON.stringify(inactive.map(describe)),
 "Only active changes apply at this age. A dated record outside its interval is absent, even if depicted in current reference images or mentioned in the biography. Never restore a limb or remove a prosthetic solely because a current image differs from the active dated anatomy. The active dated record takes precedence over conflicting broad appearance descriptions for that body region. Keep all unrelated identity traits and markings. Depict injuries in a non-graphic way; never reveal covered areas to show them."].join("\n");
}
