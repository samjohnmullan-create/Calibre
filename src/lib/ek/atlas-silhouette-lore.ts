import {z} from "zod";
import {publicCanonical,atlasGeographicScope} from "./geographic-realm";
import type {PolarSettings} from "./polar-settings";
export type CoastlineLoreEntry={id:string;type:string;name:string;realm_id:string|null;summary?:string|null;is_secret?:boolean|null;properties?:unknown};
/** No cross-realm or secret facts. Without an explicit selected world,
 * only auto-select when there is one unambiguous world/realm. */
export function coastlineLoreForWorld(entries:readonly CoastlineLoreEntry[],focusEntryId:string|null){
 const safe=entries.filter(e=>publicCanonical(e)&&(e.type==="world"||e.type==="continent"));
 return atlasGeographicScope(safe,focusEntryId).sort((a,b)=>a.type==="world"?-1:b.type==="world"?1:a.name.localeCompare(b.name));
}
/** Bound provider context only after the builder has counted all eligible mainlands. */
export function coastlineLoreScope(entries:readonly CoastlineLoreEntry[],focusEntryId:string|null){
 return coastlineLoreForWorld(entries,focusEntryId).slice(0,25);
}
const MAX_SILHOUETTE_CONTINENTS = 24;
export function suggestedContinentCount(mainland: number) {
  return Math.min(MAX_SILHOUETTE_CONTINENTS, mainland || 3);
}
const explicitPole=z.enum(["land","ice","ocean"]);
export const silhouetteSettingsSchema=z.object({
 count:z.number().int().min(1).max(MAX_SILHOUETTE_CONTINENTS),balance:z.enum(["mostly ocean with islands","balanced","mostly land with inland seas"]),
 poles:z.object({north:explicitPole,south:explicitPole}),composition:z.enum(["organic","central","asymmetric","hemispheres"]),islands:z.enum(["lore","sparse","archipelago"]),
});
export const silhouetteSuggestionSchema=silhouetteSettingsSchema.extend({reason:z.string().max(400)});
export function silhouetteLoreText(entries:readonly CoastlineLoreEntry[]){
 return entries.map(e=>{
  const props=(Array.isArray(e.properties)?e.properties:[]).filter(p=>p&&typeof p.key==="string"&&/continent|landmass|geograph|coast|island|ocean|sea|pole|hemisphere|latitude|location|border|size|shape|position/i.test(p.key)).slice(0,6).map(p=>String(p.key).slice(0,80)+": "+String(p.value??"").slice(0,140));
  return [e.type+" "+e.name.slice(0,100),e.summary?.slice(0,300),...props].filter(Boolean).join(" · ");
 }).join("\n").slice(0,6500);
}


export type LandmassRole="major"|"northPole"|"southPole"|"islands";
export function landmassRole(entry:CoastlineLoreEntry):LandmassRole{
 const properties=Array.isArray(entry.properties)?entry.properties:[];
 const kind=properties.find(p=>p&&typeof p.key==="string"&&/^(landmass type|landmass kind|geographic kind)$/i.test(p.key.trim()))?.value;
 const explicit=String(kind??"").trim().toLowerCase();
 if(/^(major continent|continent|mainland)$/.test(explicit))return "major";
 if(/^(north pole|north polar land)$/.test(explicit))return "northPole";
 if(/^(south pole|south polar land)$/.test(explicit))return "southPole";
 if(/^(island|islands|island chain|island arc|archipelago)$/.test(explicit))return "islands";
 if(/^(the )?north pole$/i.test((entry.name??"").trim()))return "northPole";
 if(/^(the )?south pole$/i.test((entry.name??"").trim()))return "southPole";
 const summary=(entry.summary??"").trim().toLowerCase();
 if(/^(the )?north pole(?:\s|$)/.test(summary))return "northPole";
 if(/^(the )?south pole(?:\s|$)/.test(summary))return "southPole";
 const description=summary.includes("—")?summary.split("—")[1]?.trim()??"":summary;
 if(/^(a |an |the )?(volcanic )?(island (arc|chain|group)|archipelago)(?:\s|$|[.,])/.test(description))return "islands";
 return "major";
}
/** An explicit rank is a canon constraint, never inferred from a name. */
export function landmassSizeRank(entry:CoastlineLoreEntry):number|null{
 const props=Array.isArray(entry.properties)?entry.properties:[];
 const raw=props.find(p=>p&&typeof p.key==="string"&&/^(landmass size rank|mainland size rank)$/i.test(p.key.trim()))?.value;
 const rank=Number(raw);return Number.isInteger(rank)&&rank>=1&&rank<=24?rank:null;
}
export function coastlineLandmassCounts(entries:readonly CoastlineLoreEntry[],poles:PolarSettings){
 const continents=entries.filter(e=>e.type==="continent"),roles=continents.map(landmassRole);
 const mainland=roles.filter(r=>r==="major").length,polar=roles.filter(r=>r==="northPole"||r==="southPole").length,islands=roles.filter(r=>r==="islands").length;
 const landPoles=Number(poles.north==="land")+Number(poles.south==="land");
 return {entries:continents.length,mainland,polar,islands,landPoles,major:Math.max(1,mainland)};
}
export function coastlineRoleText(entries:readonly CoastlineLoreEntry[]){
 return entries.filter(e=>e.type==="continent").map(e=>e.name.slice(0,100)+": "+({major:"major continental mainland",northPole:"north polar record; separate from mainland count; follow selected north pole type",southPole:"south polar record; separate from mainland count; follow selected south pole type",islands:"secondary island chain, not a separate major mainland"})[landmassRole(e)]+(landmassRole(e)==="major"&&landmassSizeRank(e)===1?"; MUST be the largest non-polar mainland by spherical surface area":landmassRole(e)==="major"&&landmassSizeRank(e)!==null?"; relative mainland size rank "+landmassSizeRank(e):"")).join("; ");
}
