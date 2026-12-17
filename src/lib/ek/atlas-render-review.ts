/** Stable snapshots of actual render inputs. Query refetch order and object
 * insertion order are not geographic changes. Ordered coordinate arrays are. */
export const byRenderId = <T extends {id:string}>(rows:readonly T[]) => [...rows].sort((a,b)=>a.id.localeCompare(b.id));
export function renderBasis(value:unknown):string {
 return JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
/** Only report categories, not private lore or instructions. */
export function changedRenderInputs(previous:string|null,current:string):string[] {
 if(!previous)return ['Render inputs'];
 const before=JSON.parse(previous),after=JSON.parse(current);
 const labels:Record<string,string>={frame:'Map frame or artwork',subject:'Map identity or scale',settings:'Render settings',geography:'Registered geography',instructions:'Instructions or protected zones',placements:'Lore and placements',paint:'Terrain masks'};
 return [...new Set([...Object.keys(before),...Object.keys(after)].filter(k=>renderBasis(before[k])!==renderBasis(after[k])).map(k=>labels[k]??'Render inputs'))];
}
