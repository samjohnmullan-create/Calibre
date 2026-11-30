import { readSpeciesVisuals, removeSpeciesVisualPaths } from "./species-visual-library";
import { identitySlots } from "./character-identity";
/** Only actual image-link fields are cleared; arbitrary lore and appearance notes stay intact. */
const imageKeys = new Set(["Figure image","Clothing image","Banner image","Token image",...identitySlots.map(s=>s.key)]);
type Property = {key:string;value:string};
export function galleryLinkedPaths(cover:string|null|undefined,properties:unknown):Set<string>{
  const paths=new Set<string>();
  if(cover)paths.add(cover);
  if(Array.isArray(properties))for(const p of properties)if(p&&imageKeys.has(p.key)&&typeof p.value==="string"&&p.value)paths.add(p.value);
  for(const ref of readSpeciesVisuals(properties))paths.add(ref.path);
  return paths;
}
export function detachGalleryPaths<T extends Property>(cover:string|null,properties:T[],paths:readonly string[]){
  const remove=new Set(paths);
  return {cover:cover&&remove.has(cover)?null:cover,properties:removeSpeciesVisualPaths(properties.filter(p=>!(imageKeys.has(p.key)&&remove.has(p.value))),paths) as T[]};
}
