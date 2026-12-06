import {isWorldArtworkPath} from "./artwork-reference";
import {galleryLinkedPaths} from "./gallery-cleanup";
import {identitySlots} from "./character-identity";
import {wardrobeAssetKind} from "./wardrobe";

export const MEDIA_COLLECTIONS=["All media","Tokens","Characters","Species","Wardrobe","Scenes","Atlas","Audio","Books","Video","Other artwork","Favourites"] as const;
export type MediaCollection=typeof MEDIA_COLLECTIONS[number];
export type MediaKind="image"|"audio"|"video";
export type MediaBucket="project-files"|"character-audio"|"world-audio";
export type MediaLink={kind:"lore"|"map"|"chapter";id:string;label:string;bookId?:string};
export type MediaAsset={
 id:string; title:string; kind:MediaKind; collections:MediaCollection[]; createdAt:string;
 captions:string[]; links:MediaLink[]; tags:string[];
 source:{kind:"file";bucket:MediaBucket;path:string}|{kind:"job";id:string;chapterId?:string;entryId?:string};
 private?:boolean;
};
type Entry={id:string;project_id:string;type:string;name:string;cover_path:string|null;properties:unknown;created_at:string;updated_at:string;tags:string[];is_secret:boolean};
type GalleryRow={project_id:string;lore_entry_id:string;storage_path:string;caption:string;created_at:string};
type MapRow={id:string;project_id:string;name:string;image_path:string|null;lore_entry_id:string|null;created_at:string};
type MapAsset={project_id:string;map_id:string;storage_path:string;version:number;created_at:string};
const unique=<T,>(values:T[])=>[...new Set(values)];
export function mediaKind(path:string):MediaKind|undefined{
 if(/\.(png|jpe?g|webp|gif|avif|svg|bmp)$/i.test(path))return "image";
 if(/\.(mp3|wav|ogg|m4a|flac)$/i.test(path))return "audio";
 if(/\.(mp4|webm|mov)$/i.test(path))return "video";
}
export function fileMedia(bucket:MediaBucket,path:string,title:string,kind:MediaKind,collections:MediaCollection[],createdAt:string,links:MediaLink[]=[],captions:string[]=[],tags:string[]=[]):MediaAsset{
 return {id:bucket+":"+path,title,kind,collections:unique(collections),createdAt,links,captions,tags,source:{kind:"file",bucket,path},private:bucket!=="project-files"};
}
function categories(entry:Entry,caption:string,path:string,kind:MediaKind):MediaCollection[]{
 const c:MediaCollection[]=[];
 if(["character","ruler"].includes(entry.type))c.push("Characters");
 if(["species","fauna","flora","biome"].includes(entry.type))c.push("Species");
 if(wardrobeAssetKind(entry.properties)||/clothing|wardrobe|garment|outfit|armou?r/i.test(caption)||/\/(?:clothing|wardrobe)[-/]/i.test(path))c.push("Wardrobe");
 if(/scene studio|storyboard|scene artwork|shot\b/i.test(caption)||/\/scene-/i.test(path)||entry.type==="event")c.push("Scenes");
 if(/\btoken\b/i.test(caption)||/\/tokens\//i.test(path))c.push("Tokens","Atlas");
 if(/map artwork/i.test(caption))c.push("Atlas");
 if(entry.type==="story"||/book cover|chapter illustration/i.test(caption))c.push("Books");
 if(kind==="audio")c.push("Audio");if(kind==="video")c.push("Video");
 return c.length?unique(c):["Other artwork"];
}
export function mergeMedia(assets:readonly MediaAsset[]):MediaAsset[]{
 const result=new Map<string,MediaAsset>();
 for(const asset of assets){
  const old=result.get(asset.id);
  if(!old){result.set(asset.id,{...asset,collections:[...asset.collections],links:[...asset.links],tags:[...asset.tags],captions:[...asset.captions]});continue;}
  old.collections=unique([...old.collections,...asset.collections]);
  if(old.collections.length>1)old.collections=old.collections.filter(c=>c!=="Other artwork");
  old.captions=unique([...old.captions,...asset.captions].filter(Boolean));
  old.tags=unique([...old.tags,...asset.tags]);
  old.links=[...new Map([...old.links,...asset.links].map(l=>[l.kind+":"+l.id,l])).values()];
  if(asset.createdAt>old.createdAt)old.createdAt=asset.createdAt;
 }
 return [...result.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));
}
/** Only canonical, accessible project records are indexed. Never enumerate arbitrary artwork storage. */
export function buildProjectArtwork(projectId:string,entries:readonly Entry[],gallery:readonly GalleryRow[],maps:readonly MapRow[],history:readonly MapAsset[],canEdit:boolean):MediaAsset[]{
 const visible=new Map(entries.filter(e=>e.project_id===projectId&&(canEdit||!e.is_secret)).map(e=>[e.id,e]));
 const rows:MediaAsset[]=[];
 function add(entry:Entry,path:string,caption:string,createdAt:string){
  const kind=mediaKind(path);if(!kind||!isWorldArtworkPath(projectId,path))return;
  rows.push(fileMedia("project-files",path,caption?entry.name+" · "+caption:entry.name,kind,categories(entry,caption,path,kind),createdAt,[{kind:"lore",id:entry.id,label:entry.name}],caption?[caption]:[],entry.tags));
 }
 // Use original gallery captions first, then current assignments and specialist references.
 for(const image of gallery){
  const e=visible.get(image.lore_entry_id);if(e&&image.project_id===projectId)add(e,image.storage_path,image.caption,image.created_at);
 }
 for(const e of visible.values()){
  if(e.cover_path)add(e,e.cover_path,"Cover",e.updated_at);
  const props=Array.isArray(e.properties)?e.properties:[];
  const slots=[{key:"Figure image",label:"Figure"},{key:"Clothing image",label:"Clothing"},{key:"Banner image",label:"Banner"},{key:"Token image",label:"Token"},...identitySlots];
  const assigned=new Set<string>(e.cover_path?[e.cover_path]:[]);
  for(const slot of slots){const path=props.find(p=>p?.key===slot.key)?.value;if(typeof path==="string"&&path){assigned.add(path);add(e,path,slot.label,e.updated_at);}}
  for(const path of galleryLinkedPaths(e.cover_path,e.properties))if(!assigned.has(path))add(e,path,"Specialist reference",e.updated_at);
 }
 const mapById=new Map(maps.filter(m=>m.project_id===projectId&&(!m.lore_entry_id||visible.has(m.lore_entry_id))).map(m=>[m.id,m]));
 function addMap(map:MapRow,path:string,title:string,createdAt:string){
  const kind=mediaKind(path);if(!kind||!isWorldArtworkPath(projectId,path))return;
  rows.push(fileMedia("project-files",path,title,kind,["Atlas",...(kind==="video"?["Video" as const]:[])],createdAt,[{kind:"map",id:map.id,label:map.name}]));
 }
 for(const row of history){const m=mapById.get(row.map_id);if(m&&row.project_id===projectId)addMap(m,row.storage_path,m.name+" · Version "+row.version,row.created_at);}
 for(const m of mapById.values())if(m.image_path)addMap(m,m.image_path,m.name+" · Current map",m.created_at);
 return mergeMedia(rows);
}
export function filterProjectMedia(assets:readonly MediaAsset[],collection:MediaCollection,kind:MediaKind|"all",query:string,favourites:ReadonlySet<string>,sort:"recent"|"oldest"|"name"){
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const filtered=assets.filter(a=>(collection==="All media"||(collection==="Favourites"?favourites.has(a.id):a.collections.includes(collection)))&&(kind==="all"||a.kind===kind)&&words.every(w=>[a.title,a.kind,...a.collections,...a.tags,...a.captions,...a.links.map(l=>l.label)].join(" ").toLowerCase().includes(w)));
 return filtered.sort((a,b)=>(sort==="name"?a.title.localeCompare(b.title):sort==="oldest"?a.createdAt.localeCompare(b.createdAt):b.createdAt.localeCompare(a.createdAt))||a.id.localeCompare(b.id));
}
