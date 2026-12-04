import {wardrobeAssetKind} from "./smart-wardrobe";
import {readPreparation} from "./natural-forge";
export type NaturalForgeMode="herbalist"|"alchemist";
type Entry={id:string;project_id:string;name:string;type:string;properties:unknown;summary?:string|null};
export function naturalForgeEntries<T extends Entry>(entries:readonly T[],projectId:string,mode:NaturalForgeMode,query="",onlyPrepared=false){
 const q=query.trim().toLowerCase();
 return entries.filter(e=>e.project_id===projectId&&(mode==="herbalist"?e.type==="flora":e.type==="artefact"&&!wardrobeAssetKind(e.properties))&&(!onlyPrepared||mode!=="alchemist"||!!readPreparation(e.properties))&&(!q||(e.name+" "+(e.summary??"")).toLowerCase().includes(q))).sort((a,b)=>a.name.localeCompare(b.name));
}
