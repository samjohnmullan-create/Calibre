import {supabase} from "@/integrations/supabase/client";
import {readAllPages} from "./pagination";
import {AUDIO_BUCKET,audioFolder,audioPath,audioTitle,isAudioName} from "./character-audio";
import {WORLD_AUDIO_BUCKET,worldAudioFolder,worldAudioPath,parseWorldAudioName} from "./world-audio";
import {buildProjectArtwork,fileMedia,type MediaAsset,type MediaCollection} from "./project-media";
import type {LoreEntry} from "./api";
import type {BackgroundAudioJob} from "./background-scene";

export async function loadProjectArtwork(projectId:string,entries:readonly LoreEntry[],canEdit:boolean){
 const [gallery,maps,history]=await Promise.all([
  readAllPages(async(offset,size)=>{const {data,error}=await supabase.from("lore_gallery_images").select("project_id,lore_entry_id,storage_path,caption,created_at").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(error)throw error;return data??[];}),
  readAllPages(async(offset,size)=>{const {data,error}=await supabase.from("maps").select("id,project_id,name,image_path,lore_entry_id,created_at").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(error)throw error;return data??[];}),
  readAllPages(async(offset,size)=>{const {data,error}=await supabase.from("map_assets").select("project_id,map_id,storage_path,version,created_at").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(error)throw error;return data??[];})
 ]);
 return buildProjectArtwork(projectId,entries,gallery,maps,history,canEdit);
}
async function listFiles(bucket:"world-audio"|"character-audio",folder:string){
 return readAllPages(async(offset,size)=>{const {data,error}=await supabase.storage.from(bucket).list(folder,{limit:size,offset,sortBy:{column:"name",order:"asc"}});if(error)throw error;return data??[];},100);
}
export async function loadWorldMediaAudio(userId:string,projectId:string){
 const folder=worldAudioFolder(userId,projectId),files=await listFiles(WORLD_AUDIO_BUCKET,folder);
 return files.flatMap(f=>{const meta=parseWorldAudioName(f.name);return f.id&&meta?[fileMedia(WORLD_AUDIO_BUCKET,worldAudioPath(folder,f.name),meta.title,"audio",["Audio",...(meta.role==="scene"?["Scenes" as const]:[])],f.created_at??"",[],[meta.role])]:[];});
}
export async function loadCharacterMediaAudio(userId:string,projectId:string,entries:readonly LoreEntry[]){
 const folder=worldAudioFolder(userId,projectId),folders=await listFiles(AUDIO_BUCKET,folder);
 const allowed=new Map(entries.filter(e=>e.project_id===projectId&&["character","ruler"].includes(e.type)).map(e=>[e.id,e]));
 const targets=folders.filter(f=>allowed.has(f.name));
 const assets:MediaAsset[]=[];
 // Only traverse known, visible character folders, with bounded parallelism.
 for(let i=0;i<targets.length;i+=6){
  const batch=await Promise.all(targets.slice(i,i+6).map(async f=>{
   const entry=allowed.get(f.name)!,path=audioFolder(userId,projectId,entry.id),files=await listFiles(AUDIO_BUCKET,path);
   return files.filter(x=>x.id&&isAudioName(x.name)).map(x=>fileMedia(AUDIO_BUCKET,audioPath(path,x.name),entry.name+" · "+audioTitle(x.name),"audio",["Audio","Characters"],x.created_at??"",[{kind:"lore",id:entry.id,label:entry.name}],["Voice"],entry.tags));
  }));
  assets.push(...batch.flat());
 }
 return assets;
}
export async function loadQueuedMediaAudio(projectId:string,entries:readonly LoreEntry[],jobs:readonly BackgroundAudioJob[]):Promise<MediaAsset[]>{
 const ready=jobs.filter(j=>j.status==="ready"&&Boolean(j.entryId)!==Boolean(j.chapterId));
 const entryById=new Map(entries.filter(e=>e.project_id===projectId).map(e=>[e.id,e]));
 const chapters=ready.some(j=>j.chapterId)?await readAllPages(async(offset,size)=>{const {data,error}=await supabase.from("chapters").select("id,title,manuscript_id").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(error)throw error;return data??[];}):[];
 const chapterById=new Map(chapters.map(c=>[c.id,c]));
 return ready.flatMap(j=>{
  const entry=j.entryId?entryById.get(j.entryId):undefined,chapter=j.chapterId?chapterById.get(j.chapterId):undefined;
  if(!entry&&!chapter)return [];
  const collections:MediaCollection[]=["Audio"];
  if(chapter)collections.push("Books");if(j.sceneId)collections.push("Scenes");
  if(entry&&["character","ruler"].includes(entry.type))collections.push("Characters");
  return [{id:"audio-job:"+j.id,title:j.label,kind:"audio" as const,collections,createdAt:j.createdAt,captions:[j.audioKind??"Narration",j.sceneTitle??""].filter(Boolean),tags:entry?.tags??[],links:entry?[{kind:"lore" as const,id:entry.id,label:entry.name}]:chapter?[{kind:"chapter" as const,id:chapter.id,label:chapter.title,bookId:chapter.manuscript_id}]:[],source:{kind:"job" as const,id:j.id,...(entry?{entryId:entry.id}:{chapterId:chapter!.id})},private:true}];
 });
}
