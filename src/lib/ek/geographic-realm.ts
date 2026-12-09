import {isCanonical} from "./canon-status";
export const geographicLoreTypes=["world","continent","region","territory","kingdom","settlement","landmark","biome","road"] as const;
export const isGeographicLore=(type:string)=>(geographicLoreTypes as readonly string[]).includes(type);
export type GeographicEntry={id:string;type:string;name:string;realm_id:string|null;summary?:string|null;is_secret?:boolean|null;properties?:unknown};
export type LocationEdge={source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
export type GeographicRealmResult={realmId:string|null;status:"assigned"|"inherited"|"ambiguous"|"unassigned"|"conflict";ancestors:Set<string>;realms:string[]};
export const permanentLocation=(e:LocationEdge)=>e.rel_type==="located_within"&&e.valid_from==null&&e.valid_to==null;
export const publicCanonical=(e:GeographicEntry)=>!e.is_secret&&isCanonical(e.properties);
/** Only permanent child -> parent containment can prove a world. Worlds
 * are roots. Follow every canonical parent path, cycle-safe; never guess
 * from names or reverse edges. Existing explicit assignments are kept. */
export function resolveGeographicRealms<T extends GeographicEntry>(entries:readonly T[],edges:readonly LocationEdge[]){
 const byId=new Map(entries.filter(e=>isGeographicLore(e.type)&&publicCanonical(e)).map(e=>[e.id,e]));
 const parents=new Map<string,string[]>();
 for(const edge of edges){
  const child=byId.get(edge.source_id),parent=byId.get(edge.target_id);
  if(!child||!parent||child.type==="world"||!permanentLocation(edge))continue;
  const list=parents.get(child.id)??[];list.push(parent.id);parents.set(child.id,list);
 }
 const result=new Map<string,GeographicRealmResult>();
 for(const entry of byId.values()){
  const ancestors=new Set<string>(),realms=new Set<string>(),stack=[entry.id];
  while(stack.length){
   const id=stack.pop()!;if(ancestors.has(id))continue;ancestors.add(id);
   const node=byId.get(id);if(!node)continue;
   if(node.realm_id)realms.add(node.realm_id);
   if(node.type!=="world")for(const parent of parents.get(id)??[])if(!ancestors.has(parent))stack.push(parent);
  }
  const ids=[...realms].sort(),realmId=ids.length===1?ids[0]:null;
  const status:GeographicRealmResult["status"]=ids.length>1?(entry.realm_id?"conflict":"ambiguous"):realmId?(entry.realm_id?"assigned":"inherited"):"unassigned";
  result.set(entry.id,{realmId,status,ancestors,realms:ids});
 }
 return result;
}
/** Read-only effective realms for Atlas. Non-geographic records keep
 * explicit assignments. Exclude unresolved geographic entries. */
export function effectiveAtlasLore<T extends GeographicEntry>(entries:readonly T[],edges:readonly LocationEdge[]){
 const resolutions=resolveGeographicRealms(entries,edges);
 return entries.filter(publicCanonical).flatMap(entry=>{
  if(!isGeographicLore(entry.type))return entry.realm_id?[entry]:[];
  const r=resolutions.get(entry.id);
  if(r?.realmId)return [{...entry,realm_id:r.realmId}];
  return entry.type==="world"&&r?.status==="unassigned"?[entry]:[];
 });
}
export function atlasGeographicScope<T extends GeographicEntry>(entries:readonly T[],focusId:string|null){
 const safe=entries.filter(publicCanonical),worlds=safe.filter(e=>e.type==="world");
 const focus=focusId?safe.find(e=>e.id===focusId):worlds.length===1?worlds[0]:undefined;
 if(focusId&&!focus)return [];
 if(focus)return focus.realm_id?safe.filter(e=>e.id===focus.id||(e.type!=="world"&&e.realm_id===focus.realm_id)):[focus];
 if(worlds.length>1)return [];
 const realms=new Set(safe.map(e=>e.realm_id).filter(Boolean));
 return realms.size===1?safe.filter(e=>!!e.realm_id):[];
}
