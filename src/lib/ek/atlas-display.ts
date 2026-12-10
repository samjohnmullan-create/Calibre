import {parseCalendarYear,type YearFormat} from "./calendar";
export type DisplayLayer={id:string;name:string;category:string;visible:boolean;locked:boolean;sort:number};
export function orderedDisplayLayers<T extends DisplayLayer>(layers:readonly T[],query=""){const q=query.trim().toLowerCase();return [...layers].sort((a,b)=>a.sort-b.sort||a.id.localeCompare(b.id)).filter(l=>!q||(l.name+" "+l.category).toLowerCase().includes(q));}
export function layerMove(layers:readonly DisplayLayer[],id:string,direction:-1|1){const ordered=orderedDisplayLayers(layers),i=ordered.findIndex(l=>l.id===id),j=i+direction;if(i<0||j<0||j>=ordered.length)return [];const next=[...ordered];[next[i],next[j]]=[next[j]!,next[i]!];return next.map((l,sort)=>({id:l.id,sort})).filter(p=>ordered.find(l=>l.id===p.id)?.sort!==p.sort);}
export function sharedLayerPreset(layers:readonly DisplayLayer[],categories:readonly string[]|null){return layers.flatMap(l=>{const visible=categories===null||categories.includes(l.category)||l.category==="custom";return l.visible===visible?[]:[{id:l.id,visible}];});}
export function validFeatureYears(from:string,to:string,calendar?:YearFormat|null){const parse=(v:string)=>{if(!v.trim())return null;const n=parseCalendarYear(v,calendar);return n!==null&&Math.abs(n)<=1000000000?n:undefined;};const a=parse(from),b=parse(to);return a===undefined||b===undefined||a!==null&&b!==null&&a>b?null:{valid_from:a,valid_to:b};}

/** Personal visibility is a display filter only. It cannot show shared-hidden
 * layers or disable fog/reveal policy. No feature or shared layer is edited. */
export const ATLAS_CHILD_OVERLAY="atlas:child-maps",ATLAS_PARENT_OVERLAY="atlas:parent-outlines",ATLAS_UNLAYERED_OVERLAY="atlas:unlayered";
export type AtlasVisibilityItem={id:string;label:string;group:string;color?:string;count?:number;disabled?:boolean;detail?:string};
export function displayLayerGroup(category:string){
 if(["landmass","natural","biomes","climate"].includes(category))return "Geography & environment";
 if(["political","influence"].includes(category))return "Political & culture";
 if(["settlements","infrastructure"].includes(category))return "Places & routes";
 if(["economy","flora","fauna"].includes(category))return "Resources & wildlife";
 if(category==="magical")return "Magic & arcana";
 return "Notes & other";
}
export function personalLayerVisible(layer:Pick<DisplayLayer,"id"|"category"|"visible">|undefined,hidden:ReadonlySet<string>){
 return layer?layer.visible&&(layer.category==="fog"||!hidden.has(layer.id)):!hidden.has(ATLAS_UNLAYERED_OVERLAY);
}
export function updatePersonalLayerSelection(previous:readonly string[],ids:readonly string[],shown:readonly string[]){
 const next=new Set(previous),visible=new Set(shown);
 for(const id of ids){if(visible.has(id))next.delete(id);else next.add(id);}
 return [...next];
}
export function parsePersonalLayerSelection(raw:unknown):string[]{
 return Array.isArray(raw)?[...new Set(raw.filter((x):x is string=>typeof x==="string"&&x.length>0&&x.length<=128))].slice(0,1000):[];
}
export function groupVisibilityItems(items:readonly AtlasVisibilityItem[],query=""){
 const q=query.trim().toLowerCase(),groups=new Map<string,AtlasVisibilityItem[]>();
 for(const item of items){
  if(q&&!(item.label+" "+item.group+" "+(item.detail??"")).toLowerCase().includes(q))continue;
  const rows=groups.get(item.group)??[];rows.push(item);groups.set(item.group,rows);
 }
 return [...groups].map(([label,items])=>({label,items}));
}
