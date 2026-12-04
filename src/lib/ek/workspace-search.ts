export function normalizeSearch(value:string){return value.normalize("NFKC").toLowerCase().trim();}
export function searchTerms(value:string){return normalizeSearch(value).match(/[\p{L}\p{N}]+/gu)?.slice(0,8)??[];}
export function prefixTsQuery(value:string){return searchTerms(value).map(t=>t.slice(0,64)+":*").join(" & ");}
export type SearchLore={id:string;name:string;summary?:string|null;tags?:string[]|null;type:string;updated_at?:string|null};
export function rankWorldLore<T extends SearchLore>(lore:readonly T[],query:string,deepIds:readonly string[],label:(type:string)=>string,limit=40){
 const q=normalizeSearch(query),terms=searchTerms(query),deep=new Set(deepIds);
 if(!q)return lore.slice(0,Math.min(12,limit));
 return lore.flatMap(e=>{const name=normalizeSearch(e.name),summary=normalizeSearch(e.summary??""),tags=(e.tags??[]).map(normalizeSearch),kind=normalizeSearch(label(e.type)),hay=[name,summary,...tags,kind].join(" ");
 const score=(name===q?100:0)+(name.startsWith(q)?50:0)+(name.includes(q)?30:0)+(tags.some(t=>t===q)?25:0)+(kind.includes(q)?12:0)+(summary.includes(q)?8:0)+(terms.length&&terms.every(t=>hay.includes(t))?10:0)+(deep.has(e.id)?5:0);
 return score>0?[{e,score}]:[];
 }).sort((a,b)=>b.score-a.score||a.e.name.localeCompare(b.e.name)||a.e.id.localeCompare(b.e.id)).slice(0,limit).map(x=>x.e);
}
