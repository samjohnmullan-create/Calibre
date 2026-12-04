import {z} from "zod";
import {publicationDraft,type PublicationDraft,type ReaderWorld} from "./open-worlds";
const archiveSchema=z.object({version:z.literal(1),projectId:z.string().uuid(),draft:publicationDraft}).strict();
export function publicationArchive(projectId:string,draft:PublicationDraft){return archiveSchema.parse({version:1,projectId,draft});}
export function importPublicationArchive(text:string,projectId:string){if(new TextEncoder().encode(text).length>2000000)throw Error("Edition draft is too large.");const a=archiveSchema.parse(JSON.parse(text));if(a.projectId!==projectId)throw Error("This draft belongs to another world.");return a.draft;}
export function editionChanges(saved:PublicationDraft|null,draft:PublicationDraft){
 const previous=new Map((saved?.entries??[]).map(e=>[e.id,e])),maps=new Map((saved?.maps??[]).map(m=>[m.id,m]));
 return {presentation:!saved||saved.title!==draft.title||saved.introduction!==draft.introduction||saved.theme!==draft.theme,added:draft.entries.filter(e=>!previous.has(e.id)).length,removed:(saved?.entries??[]).filter(e=>!draft.entries.some(x=>x.id===e.id)).length,changed:draft.entries.filter(e=>{const p=previous.get(e.id);return !!p&&(p.excerpt!==e.excerpt||p.spoiler!==e.spoiler);}).length,addedMaps:draft.maps.filter(m=>!maps.has(m.id)).length,removedMaps:(saved?.maps??[]).filter(m=>!draft.maps.some(x=>x.id===m.id)).length,changedMaps:draft.maps.filter(m=>{const p=maps.get(m.id);return !!p&&p.markers!==m.markers;}).length};
}
export function readerEntryMatches(world:ReaderWorld,query:string,type:string,revealed:readonly string[]){
 const q=query.trim().toLowerCase();
 return world.entries.filter(e=>(!type||e.type===type)&&(!e.spoiler||revealed.includes(e.id)?(e.name+" "+e.excerpt).toLowerCase().includes(q):!q)).sort((a,b)=>{
 const av=a.spoiler&&!revealed.includes(a.id),bv=b.spoiler&&!revealed.includes(b.id);
 return Number(av)-Number(bv)||(av&&bv?a.type.localeCompare(b.type)||a.id.localeCompare(b.id):a.name.localeCompare(b.name));
 });
}
export function readerDestination(world:ReaderWorld,entry:unknown,map:unknown){const e=typeof entry==="string"&&world.entries.some(e=>e.id===entry)?entry:"",m=typeof map==="string"&&world.maps.some(m=>m.id===map)?map:"";return {tab:e?"lore" as const:m?"atlas" as const:"overview" as const,entry:e,map:m};}
export const DIRECTORY_PAGE_SIZE=24;
export function directoryQuery(params:URLSearchParams){
 const q=(params.get("q")??"").normalize("NFKC").trim().slice(0,100);
 // Literal safe tokens only: PostgREST OR syntax and LIKE wildcard characters never come from callers.
 const words=q.match(/[\p{L}\p{N}]+/gu)?.slice(0,6)??[];
 const pageRaw=params.get("page")??"0",page=/^\d{1,3}$/.test(pageRaw)?Math.min(100,Number(pageRaw)):0;
 return {words,page,offset:page*DIRECTORY_PAGE_SIZE};
}
