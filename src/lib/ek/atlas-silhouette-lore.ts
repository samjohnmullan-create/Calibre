import {z} from "zod";
export type CoastlineLoreEntry={id:string;type:string;name:string;realm_id:string|null;summary?:string|null;is_secret?:boolean|null;properties?:unknown};
/** No cross-realm or secret facts. Without an explicit selected world,
 * only auto-select when there is one unambiguous world/realm. */
export function coastlineLoreScope(entries:readonly CoastlineLoreEntry[],focusEntryId:string|null){
 const safe=entries.filter(e=>!e.is_secret&&(e.type==="world"||e.type==="continent"));
 const worlds=safe.filter(e=>e.type==="world");
 const chosen=focusEntryId?safe.find(e=>e.id===focusEntryId&&e.type==="world"):worlds.length===1?worlds[0]:undefined;
 if(focusEntryId&&!chosen)return [];
 if(!chosen&&worlds.length>1)return [];
 if(chosen)return safe.filter(e=>e.id===chosen.id||e.type==="continent"&&e.realm_id===chosen.realm_id&&(chosen.realm_id!==null||worlds.length===1)).sort((a,b)=>a.type==="world"?-1:b.type==="world"?1:a.name.localeCompare(b.name)).slice(0,25);
 const realms=new Set(safe.map(e=>e.realm_id));
 return realms.size<=1?safe.slice(0,25):[];
}
const explicitPole=z.enum(["land","ice","ocean"]);
export const silhouetteSettingsSchema=z.object({
 count:z.number().int().min(1).max(24),balance:z.enum(["mostly ocean with islands","balanced","mostly land with inland seas"]),
 poles:z.object({north:explicitPole,south:explicitPole}),composition:z.enum(["organic","central","asymmetric","hemispheres"]),islands:z.enum(["lore","sparse","archipelago"]),
});
export const silhouetteSuggestionSchema=silhouetteSettingsSchema.extend({reason:z.string().max(400)}).refine(v=>v.count>=Number(v.poles.north==="land")+Number(v.poles.south==="land"),"Land poles count as continents.");
export function silhouetteLoreText(entries:readonly CoastlineLoreEntry[]){
 return entries.map(e=>{
  const props=(Array.isArray(e.properties)?e.properties:[]).filter(p=>p&&typeof p.key==="string"&&/continent|landmass|geograph|coast|island|ocean|sea|pole|hemisphere|latitude|location|border|size|shape|position/i.test(p.key)).slice(0,6).map(p=>String(p.key).slice(0,80)+": "+String(p.value??"").slice(0,140));
  return [e.type+" "+e.name.slice(0,100),e.summary?.slice(0,300),...props].filter(Boolean).join(" · ");
 }).join("\n").slice(0,6500);
}
