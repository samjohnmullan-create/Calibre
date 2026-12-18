import type {Feature,Layer,LoreEntry,MapRow} from "./api";
import {isBlankWorld} from "./atlas-blank";
import type {WorldPlan} from "./world-plan";
import {isCanonical} from "./canon-status";
import type {Pt,Rect} from "./geometry";
import {bbox,pointInPolygon} from "./geometry";
import {ringsMeet} from "./world-geology";
import {stampInfo,stampSize} from "./atlas-stamps";

export const WORLD_MASK_GROUPS=[
 {id:"land",label:"Land & Ocean",category:"natural"},
 {id:"elevation",label:"Elevation",category:"natural"},
 {id:"climate",label:"Climate",category:"climate"},
 {id:"biomes",label:"Biomes",category:"biomes"},
 {id:"water",label:"Water",category:"natural"},
 {id:"phenomena",label:"World Phenomena",category:"magical"},
] as const;
export type WorldMaskGroup=typeof WORLD_MASK_GROUPS[number]["id"];
export const WORLD_MASK_TYPES=[
 ["shelf","land","Continental shelf","#62b3c5"],["deep-ocean","land","Deep ocean","#233c83"],
 ["lowland","elevation","Lowlands","#a4ad69"],["highland","elevation","Highlands","#be9770"],["mountains","elevation","Mountain range","#7f7987"],["plateau","elevation","Plateau","#a4774b"],
 ["tropical","climate","Tropical","#f6a44c"],["temperate","climate","Temperate","#85c578"],["arid","climate","Arid","#e3bd59"],["cold","climate","Cold","#8daee9"],["polar","climate","Polar","#d7e9f2"],
 ["forest","biomes","Temperate forest","#356b48"],["rainforest","biomes","Rainforest","#15784b"],["grassland","biomes","Grassland","#8fa853"],["savanna","biomes","Savanna","#cca452"],["desert","biomes","Desert","#d58a46"],["red-desert","biomes","Red desert","#b64932"],["tundra","biomes","Tundra","#a0b5a6"],["ice","biomes","Ice & glaciers","#d4edf6"],["volcanic","biomes","Volcanic terrain","#49404a"],["wetland","biomes","Wetlands","#439887"],["custom-biome","biomes","Custom lore biome","#a46d59"],
 ["shallows","water","Shallow seas","#41bfc8"],["reef","water","Reef systems","#3acfc2"],["coastal-sand","water","Sandy coastline","#ead498"],["delta","water","Major delta","#658fab"],
 ["corruption","phenomena","Corrupted lands","#7b3d9c"],["enchanted","phenomena","Enchanted landscape","#db79b8"],["crystals","phenomena","Crystal territories","#41c5ec"],["rift","phenomena","World rift","#cf4f88"],["floating","phenomena","Floating realms","#b1a3ee"],["magical-sea","phenomena","Enchanted ocean","#486bb4"],["eternal-storm","phenomena","Perpetual storm","#798ca9"],["custom-phenomenon","phenomena","Custom lore phenomenon","#9b69c1"],
] as const;
export type WorldMaskType=typeof WORLD_MASK_TYPES[number][0];
export const worldMaskType=(id:unknown)=>WORLD_MASK_TYPES.find(t=>t[0]===id);
export type WorldMaskStyle={version:1;type:WorldMaskType;mode:"area"|"brush";width:number;strength:number;feather:number};
export type WorldMask={id:string;geometry:Pt[];meta:WorldMaskStyle;name:string;loreId:string|null;legacy?:boolean;centre?:Pt;sort:number;layerId:string|null};
export type WorldMaskRow=Pick<Feature,"id"|"kind"|"geometry"|"style"|"label"|"lore_entry_id"|"layer_id"|"sort"> & {is_secret?:boolean;valid_from?:number|null;valid_to?:number|null};
export const isWorldMaskFeature=(f:Pick<Feature,"style">)=>!!(f.style as {atlas_world_mask?:unknown})?.atlas_world_mask;
export function validWorldMaskStyle(value:unknown):WorldMaskStyle|null{
 const m=value as Partial<WorldMaskStyle>|null;
 if(!m||m.version!==1||!worldMaskType(m.type)||!(m.mode==="area"||m.mode==="brush")||typeof m.width!=="number"||!Number.isFinite(m.width)||m.width<.002||m.width>.25||typeof m.strength!=="number"||!Number.isInteger(m.strength)||m.strength<1||m.strength>100||typeof m.feather!=="number"||!Number.isInteger(m.feather)||m.feather<0||m.feather>100)return null;
 return m as WorldMaskStyle;
}
const validPoint=(p:unknown):p is Pt=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1);
export function readWorldMask(f:WorldMaskRow):WorldMask|null{
 if(f.is_secret||f.valid_from!=null||f.valid_to!=null)return null;
 const meta=validWorldMaskStyle((f.style as {atlas_world_mask?:unknown})?.atlas_world_mask);
 if(!meta||f.kind!==(meta.mode==="area"?"area":"line")||!Array.isArray(f.geometry)||f.geometry.length<(meta.mode==="area"?3:2)||f.geometry.length>512||!f.geometry.every(validPoint))return null;
 return {id:f.id,geometry:f.geometry,meta,name:f.label||worldMaskType(meta.type)![2],loreId:f.lore_entry_id,sort:f.sort??0,layerId:f.layer_id};
}
const LEGACY:Record<string,WorldMaskType>={forest:"forest",grove:"forest",rainforest:"rainforest",meadow:"grassland",savanna:"savanna",taiga:"forest",tundra:"tundra",dunes:"desert",badlands:"red-desert",saltbasin:"desert",glacier:"ice",moraine:"ice",volcano:"volcanic",lavafield:"volcanic",marsh:"wetland",mangrove:"wetland",reef:"reef",riverdelta:"delta",tidalflat:"shallows",blight:"corruption",crystals:"crystals",skyisle:"floating",rift:"rift",rocks:"mountains",karst:"highland",erosion:"highland"};
export function maskEllipse(point:Pt,width:number,w:number,h:number):Pt[]{
 const rx=width*Math.min(w,h)/w/2,ry=width*Math.min(w,h)/h/2;
 const pts=Array.from({length:24},(_,i):Pt=>[Math.max(0,Math.min(1,point[0]+rx*Math.cos(i*Math.PI/12))),Math.max(0,Math.min(1,point[1]+ry*Math.sin(i*Math.PI/12)))]);return pts.filter((p,i)=>i===0||Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1])>1e-10).filter((p,i,a)=>i!==a.length-1||Math.hypot(p[0]-a[0][0],p[1]-a[0][1])>1e-10);
}
/** Broad existing stamps are interpreted as footprint masks without changing
 * or deleting their original rows. Small landmarks stay in the deeper map. */
export function legacyWorldMask(f:WorldMaskRow,w:number,h:number):WorldMask|null{
 if(f.is_secret||f.valid_from!=null||f.valid_to!=null||f.kind!=="marker"||!validPoint(f.geometry?.[0]))return null;
 const stamp=stampInfo(f.style?.icon),type=stamp&&LEGACY[stamp.kind];
 if(!type)return null;
 const width=Math.max(.002,Math.min(.25,stampSize(w,h,Math.max(.5,Math.min(4,f.style.marker_scale??1)))/Math.min(w,h)));
 return {id:f.id,geometry:maskEllipse(f.geometry[0],width,w,h),meta:{version:1,type,mode:"area",width,strength:80,feather:40},name:stamp!.name,loreId:f.lore_entry_id,legacy:true,centre:f.geometry[0],sort:f.sort??0,layerId:f.layer_id};
}
export function orderWorldMasks(masks:readonly WorldMask[]):WorldMask[]{
 return [...masks].sort((a,b)=>Number(!!b.legacy)-Number(!!a.legacy)||a.sort-b.sort||a.id.localeCompare(b.id));
}
/** Each category remains independent; the selected category is drawn last. */
export function worldMaskDisplayGroups(masks:readonly WorldMask[],active?:WorldMaskGroup,all=true){
 const ordered=orderWorldMasks(masks);
 const groups=WORLD_MASK_GROUPS.map(g=>g.id).filter(g=>all||!active||g===active);
 if(active){const i=groups.indexOf(active);if(i>=0)groups.push(...groups.splice(i,1));}
 return groups.map(group=>({group,masks:ordered.filter(m=>worldMaskType(m.meta.type)?.[1]===group)})).filter(g=>g.masks.length);
}
export const MAX_WORLD_MASK_BATCH=160;
export function worldMasks(features:WorldMaskRow[],layers:Pick<Layer,"id"|"visible"|"category">[],w:number,h:number){
 const allowed=new Set(layers.filter(l=>l.visible&&l.category!=="fog").map(l=>l.id));
 return orderWorldMasks(features.filter(f=>!f.layer_id||allowed.has(f.layer_id)).flatMap(f=>readWorldMask(f)??legacyWorldMask(f,w,h)??[]));
}
export function maskOverlaps(m:WorldMask,crop:Rect,w:number,h:number){
 const b=bbox(m.geometry),r=m.meta.mode==="brush"?m.meta.width*Math.min(w,h)/2:0;
 return b.x1+r/w>=crop.x0&&b.x0-r/w<=crop.x1&&b.y1+r/h>=crop.y0&&b.y0-r/h<=crop.y1;
}
export function maskLoreGroup(e:Pick<LoreEntry,"type"|"name"|"summary">):WorldMaskGroup|null{
 if(e.type==="biome")return "biomes";
 if(e.type==="magic")return "phenomena";
 const text=(e.name+" "+(e.summary??"")).toLowerCase();
 if(!["landmark","region","continent","area","location"].includes(e.type))return null;
 if(/\b(enchanted|cursed|corrupted|magical|rift|floating|crystal|supernatural)\b/.test(text))return "phenomena";
 if(/\b(ocean|sea|reef|delta|lake|waterway)\b/.test(text))return "water";
 if(/\b(mountain|plateau|highland|lowland)\b/.test(text))return "elevation";
 if(/\b(forest|rainforest|desert|tundra|savanna|grassland|wetland|glacier)\b/.test(text))return "biomes";
 if(/\b(climate|polar|tropical|temperate|arid)\b/.test(text))return "climate";
 return null;
}
export function worldMaskLore(map:MapRow,lore:LoreEntry[],group:WorldMaskGroup){
 return lore.filter(e=>e.project_id===map.project_id&&!e.is_secret&&(!e.realm_id||!map.realm_id||e.realm_id===map.realm_id)&&isCanonical(e.properties)&&maskLoreGroup(e)===group);
}
export function maskHit(m:WorldMask,p:Pt,w:number,h:number){
 if(m.meta.mode==="area")return pointInPolygon(p,m.geometry);
 const r=m.meta.width*Math.min(w,h)/2;
 for(let i=1;i<m.geometry.length;i++){
   const a=m.geometry[i-1],b=m.geometry[i],x=(p[0]-a[0])*w,y=(p[1]-a[1])*h,dx=(b[0]-a[0])*w,dy=(b[1]-a[1])*h,t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
   if(Math.hypot(x-t*dx,y-t*dy)<=r)return true;
 }
 return false;
}
export function maskLayerName(group:WorldMaskGroup){return "World masks · "+WORLD_MASK_GROUPS.find(g=>g.id===group)!.label;}

/** Physical surfaces are independent of visual layer visibility. Hiding an
 * outline must never permit a biome to spill into the ocean. */
export type WorldMaskCoast=Pick<WorldPlan,"landmasses"|"lakes">&{rivers?:{name:string;pts:Pt[];width?:number}[]};
export type WorldMaskSurface="land"|"ocean"|"both";
export function worldMaskSurface(type:WorldMaskType):WorldMaskSurface{
 if(["shelf","deep-ocean","shallows","reef","magical-sea"].includes(type))return "ocean";
 if(type==="eternal-storm")return "both";
 return "land";
}
type CoastMap=Pick<MapRow,"id"|"project_id"|"scale"|"parent_map_id"|"image_path">;
export function worldMaskCoast(map:CoastMap,features:readonly WorldMaskRow[],layers:readonly Pick<Layer,"id"|"category">[],plan:WorldMaskCoast|null|undefined,water:Pick<WorldMaskCoast,"lakes"|"rivers">|null|undefined):WorldMaskCoast|null{
 const blank=isBlankWorld(map);
 const landLayers=new Set(layers.filter(l=>l.category==="landmass").map(l=>l.id));
 const outlines=features.filter(f=>f.kind==="area"&&!f.is_secret&&f.valid_from==null&&f.valid_to==null&&!isWorldMaskFeature(f)&&!!f.layer_id&&landLayers.has(f.layer_id)&&Array.isArray(f.geometry)&&f.geometry.length>=3&&f.geometry.every(validPoint));
 // Accepted physical land remains authoritative. Independently drawn new
 // continents extend it, without replacing old coasts with traced polygons.
 const registered=plan?.landmasses??[];
 const landmasses=!blank&&registered.length?[...registered,...outlines.filter(f=>
  (f.style as {atlas_draw?:{version?:number}})?.atlas_draw?.version===1&&!registered.some(r=>ringsMeet(r,f.geometry))).map(f=>f.geometry)]:outlines.map(f=>f.geometry);
 if(!blank&&!landmasses.length)return null;
 const rivers=(water?.rivers??plan?.rivers??[]).filter(r=>typeof r.width==="number"&&Number.isFinite(r.width)&&r.width>0);
 return {landmasses,lakes:water?.lakes??plan?.lakes??[],...(rivers.length?{rivers}:{})};
}
export function maskSurfaceAt(type:WorldMaskType,point:Pt,coast:WorldMaskCoast|null,w=1,h=1):boolean{
 const surface=worldMaskSurface(type);
 if(!validPoint(point))return false;
 if(surface==="both")return true;
 if(!coast?.landmasses)return false;
 const inland=coast.landmasses.some(r=>pointInPolygon(point,r));
 if(surface==="ocean")return !inland;
 if(!inland||coast.lakes.some(l=>pointInPolygon(point,l.pts)))return false;
 for(const river of coast.rivers??[]){if(!river.width)continue;for(let i=1;i<river.pts.length;i++){const a=river.pts[i-1],b=river.pts[i],dx=(b[0]-a[0])*w,dy=(b[1]-a[1])*h,x=(point[0]-a[0])*w,y=(point[1]-a[1])*h,t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));if(Math.hypot(x-t*dx,y-t*dy)<=river.width*h/2)return false;}}
 return true;
}
/** Pick a label (and selection target) in the *visible* part of a mask. */
export function maskSurfaceAnchor(m:WorldMask,w:number,h:number,coast:WorldMaskCoast|null):Pt|null{
 const valid=(p:Pt)=>maskSurfaceAt(m.meta.type,p,coast,w,h)&&maskHit(m,p,w,h);
 const b=bbox(m.geometry),mid:Pt=[(b.x0+b.x1)/2,(b.y0+b.y1)/2];
 if(valid(mid))return mid;
 const step=Math.max(1,Math.floor(m.geometry.length/32));
 for(let i=0;i<m.geometry.length;i+=step){
  const p=m.geometry[i],q=m.geometry[(i+1)%m.geometry.length],center:Pt=[(p[0]+q[0])/2,(p[1]+q[1])/2];
  if(valid(p))return p;
  if(valid(center))return center;
  const t:Pt=[p[0]*.98+mid[0]*.02,p[1]*.98+mid[1]*.02];if(valid(t))return t;
 }
 const r=m.meta.mode==="brush"?m.meta.width*Math.min(w,h)/2:0;
 const x0=Math.max(0,b.x0-r/w),x1=Math.min(1,b.x1+r/w),y0=Math.max(0,b.y0-r/h),y1=Math.min(1,b.y1+r/h);
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){
  const p:Pt=[x0+(x+.5)/16*(x1-x0),y0+(y+.5)/16*(y1-y0)];
  if(valid(p))return p;
 }
 return null;
}
