export type AtlasMapNode={id:string;name:string;parent_map_id:string|null;realm_id:string|null;scale:string;image_path:string|null;calibration_status?:string|null};
export function atlasCatalog<T extends AtlasMapNode>(maps:readonly T[],query:string,realm:string,scale:string){
 const byId=new Map(maps.map(m=>[m.id,m])),terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const chain=(m:T)=>{const result:T[]=[];const seen=new Set<string>();let next:T|undefined=m;while(next&&!seen.has(next.id)){seen.add(next.id);result.unshift(next);next=next.parent_map_id?byId.get(next.parent_map_id):undefined;}return {items:result,cycle:!!next};};
 const rows=maps.map(map=>({map,...chain(map)}));
 return rows.filter(r=>(!realm||r.map.realm_id===realm||r.items.some(m=>m.realm_id===realm))&&(!scale||r.map.scale===scale)&&terms.every(t=>r.items.map(m=>m.name+" "+m.scale).join(" ").toLowerCase().includes(t))).sort((a,b)=>a.items.map(m=>m.name).join("/").localeCompare(b.items.map(m=>m.name).join("/")));
}
