import type {Feature,MapRow} from "./api";
import {bbox,pointInPolygon,type Pt,type Rect} from "./geometry";
import {coverageOf} from "./maps";
import {DEFAULT_STYLE_REF} from "./map-styles";
import type {RenderTarget} from "./atlas-render-hierarchy";
export type AtlasArea={id:string;name:string;scale:string;target?:RenderTarget;features:Feature[];maps:MapRow[];rings:Pt[][];frame:Rect|null};
const areaOf=(r:Pt[])=>{const b=bbox(r);return (b.x1-b.x0)*(b.y1-b.y0);};
const style=(m:MapRow)=>m.style_ref??DEFAULT_STYLE_REF;
export function preferredAreaMap(area:AtlasArea,parent:MapRow):MapRow|undefined{
 return area.maps.filter(m=>!!m.image_path).sort((a,b)=>Number(style(b)===style(parent))-Number(style(a)===style(parent))||Number(b.calibration_status==="calibrated")-Number(a.calibration_status==="calibrated")||a.name.localeCompare(b.name)||a.id.localeCompare(b.id))[0];
}
/** Build from the same canonical Render Manager targets and visible features.
 * Existing child maps remain reachable even if their original outline is gone.
 * Navigation never creates or reparents maps and never invents geography. */
export function atlasAreas(parent:MapRow,targets:readonly RenderTarget[],visible:readonly Feature[],children:readonly MapRow[],showChildOutlines:boolean):AtlasArea[]{
 const kids=children.filter(c=>c.parent_map_id===parent.id&&c.project_id===parent.project_id&&c.realm_id===parent.realm_id);
 const used=new Set<string>(),result:AtlasArea[]=[];
 const byChild=new Map(kids.map(c=>[c.id,c])),byLore=new Map<string,Feature[]>(),byId=new Map<string,Feature>();
 for(const f of visible){
  if(f.is_secret||f.valid_from!=null||f.valid_to!=null||f.style?.region_proposal||f.map_id!==parent.id||f.kind!=="area"&&f.kind!=="marker")continue;
  byId.set(f.id,f);
  if(f.lore_entry_id){const list=byLore.get(f.lore_entry_id)??[];list.push(f);byLore.set(f.lore_entry_id,list);}
 }
 for(const target of targets){
  const features=(target.entryId?byLore.get(target.entryId)??[]:byId.has(target.id)?[byId.get(target.id)!]:[]).filter(f=>target.scale==="settlement"?f.kind==="marker":f.kind==="area");
  const maps=target.maps.flatMap(m=>{const c=byChild.get(m.id);return c?[c]:[];});
  if(!features.length&&!maps.length)continue;
  maps.forEach(m=>used.add(m.id));
  const rings=features.filter(f=>f.kind==="area"&&f.geometry.length>=3).map(f=>f.geometry);
  if(showChildOutlines)for(const c of maps){const ring=coverageOf(c);if(ring&&ring.length>=3)rings.push(ring);}
  result.push({id:"target:"+target.id,name:target.name,scale:target.scale,target,features,maps,rings,frame:target.rect});
 }
 for(const c of kids)if(!used.has(c.id)){
  const ring=coverageOf(c);
  if(!ring||ring.length<3)continue;
  result.push({id:"child:"+c.id,name:c.name,scale:c.scale,features:[],maps:[c],rings:showChildOutlines?[ring]:[],frame:bbox(ring)});
 }
 return result;
}
/** Geographic tapping uses real polygons rather than rectangular render crops.
 * Point hits come from the existing viewport hit test, including marker radius. */
export function areasAt(areas:readonly AtlasArea[],point:Pt,hitIds:ReadonlySet<string>):AtlasArea[]{
 return areas.filter(a=>a.features.some(f=>f.kind==="marker"&&hitIds.has(f.id))||a.rings.some(r=>pointInPolygon(point,r))).sort((a,b)=>{
  const measure=(x:AtlasArea)=>x.features.some(f=>f.kind==="marker"&&hitIds.has(f.id))?0:Math.min(...x.rings.filter(r=>pointInPolygon(point,r)).map(areaOf));
  return measure(a)-measure(b)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
 });
}
/** Ambiguous coverage opens only a previously selected area or a unique hit.
 * A double-tap never picks an arbitrary sibling or triggers a new generation. */
export function doubleTapArea(hits:readonly AtlasArea[],selectedId:string|null,parent:MapRow):MapRow|undefined{
 const area=hits.find(a=>a.id===selectedId)??(hits.length===1?hits[0]:undefined);
 return area&&preferredAreaMap(area,parent);
}
