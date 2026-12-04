import {canonState,type CanonState} from "./canon-status";
export type LoreFilters={query:string;category:string|null;tag:string|null;type:string;canon:CanonState|"all";favourite:boolean;secret:"all"|"visible"|"secret";sort:"recent"|"name"|"type"|"oldest"};
export const DEFAULT_LORE_FILTERS:LoreFilters={query:"",category:null,tag:null,type:"",canon:"all",favourite:false,secret:"all",sort:"recent"};
export type LibraryEntry={id:string;name:string;type:string;summary:string|null;tags:string[]|null;properties:unknown;is_favorite:boolean;is_secret:boolean;updated_at?:string;created_at?:string};
export function filterLoreLibrary<T extends LibraryEntry>(entries:readonly T[],f:LoreFilters,category:(type:string)=>string){
 const q=f.query.trim().toLowerCase(),terms=q.split(/\s+/).filter(Boolean);
 return entries.filter(e=>(!f.category||category(e.type)===f.category)&&(!f.type||e.type===f.type)&&(!f.tag||(e.tags??[]).some(t=>t.toLowerCase()===f.tag!.toLowerCase()))&&(f.canon==="all"||canonState(e.properties)===f.canon)&&(!f.favourite||e.is_favorite)&&(f.secret==="all"||(f.secret==="secret"?e.is_secret:!e.is_secret))&&terms.every(t=>[e.name,e.summary??"",...(e.tags??[]),e.type,category(e.type)].join(" ").toLowerCase().includes(t))).sort((a,b)=>f.sort==="name"?a.name.localeCompare(b.name)||a.id.localeCompare(b.id):f.sort==="type"?a.type.localeCompare(b.type)||a.name.localeCompare(b.name):f.sort==="oldest"?(a.created_at??"").localeCompare(b.created_at??"")||a.name.localeCompare(b.name):(b.updated_at??"").localeCompare(a.updated_at??"")||a.name.localeCompare(b.name));
}
export const LORE_PAGE_SIZE=24;
export function pageOf<T>(list:readonly T[],page:number,size=LORE_PAGE_SIZE){const count=Math.max(1,Math.ceil(list.length/size)),safe=Math.min(count-1,Math.max(0,Number.isFinite(page)?Math.floor(page):0));return {page:safe,count,items:list.slice(safe*size,(safe+1)*size),start:list.length?safe*size+1:0,end:Math.min(list.length,(safe+1)*size)};}
