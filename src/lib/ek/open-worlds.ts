import {z} from "zod";
import {isCanonical} from "./canon-status";
const id=z.string().uuid(),point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
export const MAX_PUBLIC_ART=3500000;
export const publicationCode=z.string().regex(/^[0-9a-f]{48}$/);
export const publicationVisibility=z.enum(["private","link","members","public"]);
export const publicationTheme=z.enum(["hearth","parchment","midnight"]);
export const publicationDraft=z.object({title:z.string().trim().min(1).max(160),introduction:z.string().trim().max(3000),theme:publicationTheme,entries:z.array(z.object({id,excerpt:z.string().max(4000),spoiler:z.boolean()}).strict()).max(100),maps:z.array(z.object({id,markers:z.boolean()}).strict()).max(8)}).strict().refine(v=>new Set(v.entries.map(e=>e.id)).size===v.entries.length&&new Set(v.maps.map(m=>m.id)).size===v.maps.length,"Duplicate selection.");
export type PublicationDraft=z.infer<typeof publicationDraft>;
const publishedEntry=z.object({id,name:z.string().max(160),type:z.string().max(80),excerpt:z.string().max(4000),spoiler:z.boolean()}).strict();
const marker=z.object({id,entryId:id,point}).strict();
const publishedMap=z.object({id,name:z.string().max(160),scale:z.string().max(40),width:z.number().int().min(1).max(16384),height:z.number().int().min(1).max(16384),parentId:id.nullable(),path:z.string().max(1024),mime:z.enum(["image/png","image/jpeg","image/webp"]),size:z.number().int().min(1).max(MAX_PUBLIC_ART),sha256:z.string().regex(/^[0-9a-f]{64}$/).optional(),markers:z.array(marker).max(150),includeMarkers:z.boolean()}).strict();
export const snapshotSchema=z.object({version:z.literal(1),entries:z.array(publishedEntry).max(100),maps:z.array(publishedMap).max(8)}).strict();
export type Snapshot=z.infer<typeof snapshotSchema>;
export type ReaderWorld={title:string;introduction:string;theme:z.infer<typeof publicationTheme>;entries:Snapshot["entries"];maps:Omit<Snapshot["maps"][number],"path"|"mime"|"size"|"sha256"|"includeMarkers">[]};
export type SourceEntry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown};
export type SourceMap={id:string;project_id:string;parent_map_id:string|null;lore_entry_id:string|null;name:string;scale:string;image_path:string|null;width:number|null;height:number|null};
export type SourceAsset={map_id:string;project_id:string;storage_path:string;size_bytes:number;mime:string};
export type SourceMarker={id:string;project_id:string;map_id:string;kind:string;lore_entry_id:string|null;is_secret:boolean;layer_id:string|null;geometry:unknown};
export type SourceLayer={id:string;project_id:string;category:string;visible:boolean};
export type Sources={entries:SourceEntry[];maps:SourceMap[];assets:SourceAsset[];markers:SourceMarker[];layers:SourceLayer[]};
export function eligibleLore(e:SourceEntry|undefined,projectId:string){return !!e&&e.project_id===projectId&&e.is_secret===false&&isCanonical(e.properties);}
export function eligibleMap(map:SourceMap|undefined,maps:readonly SourceMap[],lore:readonly SourceEntry[],projectId:string){
 const seen=new Set<string>();let m=map;
 while(m){if(m.project_id!==projectId||seen.has(m.id)||m.lore_entry_id&&!eligibleLore(lore.find(e=>e.id===m!.lore_entry_id),projectId))return false;seen.add(m.id);if(!m.parent_map_id)return true;const p=maps.find(x=>x.id===m!.parent_map_id);if(!p)return false;m=p;}
 return false;
}
export function safeAsset(m:SourceMap,a:SourceAsset|undefined,projectId:string){
 return !!a&&m.project_id===projectId&&a.project_id===projectId&&a.map_id===m.id&&a.storage_path===m.image_path&&a.storage_path===projectId+"/maps/"+m.id+"/"+a.storage_path.split("/").at(-1)&&/^v[0-9]+\.(png|jpe?g|webp)$/i.test(a.storage_path.split("/").at(-1)??"")&&Number.isInteger(a.size_bytes)&&a.size_bytes>=1&&a.size_bytes<=MAX_PUBLIC_ART&&["image/png","image/jpeg","image/webp"].includes(a.mime);
}
function eligibleMarker(f:SourceMarker|undefined,mapId:string,projectId:string,layers:readonly SourceLayer[],entryIds:Set<string>){
 if(!f||f.project_id!==projectId||f.map_id!==mapId||f.kind!=="marker"||f.is_secret!==false||!f.lore_entry_id||!entryIds.has(f.lore_entry_id)||!f.layer_id)return null;
 const l=layers.find(x=>x.id===f.layer_id&&x.project_id===projectId&&x.visible&&x.category!=="fog");if(!l||!Array.isArray(f.geometry))return null;
 const p=point.safeParse(f.geometry[0]);return p.success?{id:f.id,entryId:f.lore_entry_id,point:p.data}:null;
}
export function buildSnapshot(projectId:string,draft:PublicationDraft,sources:Sources):Snapshot{
 const d=publicationDraft.parse(draft),{entries,maps,assets,markers,layers}=sources;
 const published=d.entries.map(s=>{const e=entries.find(e=>e.id===s.id);if(!eligibleLore(e,projectId))throw Error("A selected lore entry is secret, noncanonical, missing or outside this world.");return {id:s.id,name:e!.name.slice(0,160),type:e!.type.slice(0,80),excerpt:s.excerpt,spoiler:s.spoiler};});
 const ids=new Set(published.map(e=>e.id)),mapIds=new Set(d.maps.map(m=>m.id));
 const out=d.maps.map(s=>{const m=maps.find(m=>m.id===s.id),a=assets.find(a=>a.map_id===s.id&&a.storage_path===m?.image_path);
  if(!m||!eligibleMap(m,maps,entries,projectId)||!safeAsset(m,a,projectId))throw Error("Selected map is restricted, unregistered, too large or unavailable. Only registered PNG/JPEG/WebP artwork up to 3.5 MB is supported.");
  const pins=s.markers?markers.flatMap(f=>{const p=eligibleMarker(f,m.id,projectId,layers,ids);return p?[p]:[];}):[];
  if(pins.length>150)throw Error("A selected map has over 150 reader markers. Publish without markers or narrow the lore selection.");
  return {id:m.id,name:m.name.slice(0,160),scale:m.scale.slice(0,40),width:m.width,height:m.height,parentId:m.parent_map_id&&mapIds.has(m.parent_map_id)?m.parent_map_id:null,path:a!.storage_path,mime:a!.mime,size:a!.size_bytes,markers:pins,includeMarkers:s.markers};
 });
 return snapshotSchema.parse({version:1,entries:published,maps:out});
}
export function readerProjection(profile:{title:string;introduction:string;theme:z.infer<typeof publicationTheme>},snap:Snapshot):ReaderWorld{
 return {title:profile.title,introduction:profile.introduction,theme:profile.theme,entries:snap.entries,maps:snap.maps.map(({path,mime,size,sha256,includeMarkers,...rest})=>({...rest,markers:rest.markers.filter(p=>snap.entries.some(e=>e.id===p.entryId&&!e.spoiler))}))};
}
export function restrictSnapshot(projectId:string,snap:Snapshot,sources:Sources):Snapshot{
 const entries=snap.entries.filter(e=>eligibleLore(sources.entries.find(x=>x.id===e.id),projectId)),ids=new Set(entries.map(e=>e.id));
 const maps=snap.maps.filter(m=>{const row=sources.maps.find(x=>x.id===m.id),a=sources.assets.find(x=>x.map_id===m.id&&x.storage_path===m.path);return !!row&&row.image_path===m.path&&eligibleMap(row,sources.maps,sources.entries,projectId)&&safeAsset(row,a,projectId)&&a?.size_bytes===m.size&&a?.mime===m.mime;}).map(m=>({...m,markers:m.markers.filter(p=>{const current=eligibleMarker(sources.markers.find(f=>f.id===p.id),m.id,projectId,sources.layers,ids);return !!current&&current.entryId===p.entryId&&current.point[0]===p.point[0]&&current.point[1]===p.point[1];})}));
 const mapIds=new Set(maps.map(m=>m.id));return {version:1,entries,maps:maps.map(m=>({...m,parentId:m.parentId&&mapIds.has(m.parentId)?m.parentId:null}))};
}
export function isPublicationVisible(visibility:string,member:boolean){return visibility==="public"||visibility==="link"||visibility==="members"&&member;}
export function imageSignatureMatches(bytes:Uint8Array,mime:string){
 if(mime==="image/png")return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(mime==="image/jpeg")return bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 return mime==="image/webp"&&bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
}
