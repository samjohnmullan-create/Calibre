import {z} from "zod";
import {narrationRequest} from "./narration";
export const MAX_BACKGROUND_SCENE_PARTS=12;
export const MAX_CHAPTER_AUDIO_CHARS=15000;
export const MAX_CHAPTER_AUDIO_PARTS=60;
export const backgroundSceneRequest=narrationRequest.pick({projectId:true,chapterId:true}).extend({
 sceneId:z.string().uuid(),label:z.string().trim().min(1).max(60),
 parts:z.array(narrationRequest.pick({text:true,speaker:true,delivery:true})).min(1).max(MAX_BACKGROUND_SCENE_PARTS)
}).strict().refine(v=>v.parts.reduce((n,p)=>n+p.text.length,0)<=2000,"Scene must be 2,000 characters or shorter.");
export type BackgroundScenePart=z.infer<typeof backgroundSceneRequest>["parts"][number];
export type BackgroundAudioJob={id:string;chapterId:string|null;entryId?:string|null;audioKind?:"speech"|"ambience"|"effects"|"music"|"music-pro";label:string;status:"queued"|"running"|"ready"|"failed";createdAt:string;error:string|null;sceneId?:string|null;scenePosition?:number|null;sceneTotal?:number|null;sceneTitle?:string|null};
export function groupBackgroundScenes(jobs:readonly BackgroundAudioJob[]){
 const groups=new Map<string,BackgroundAudioJob[]>();
 for(const job of jobs){if(job.sceneId){const group=groups.get(job.sceneId)??[];group.push(job);groups.set(job.sceneId,group);}}
 return [...groups.entries()].map(([id,items])=>{
  const parts=[...items].sort((a,b)=>(a.scenePosition??0)-(b.scenePosition??0)),total=parts[0]?.sceneTotal??0;
  const complete=total>0&&total<=MAX_CHAPTER_AUDIO_PARTS&&parts.length===total&&parts.every((p,i)=>p.scenePosition===i+1&&p.sceneTotal===total&&p.chapterId===parts[0]?.chapterId&&p.status==="ready");
  return {id,title:parts[0]?.sceneTitle??"Narrated scene",chapterId:parts[0]?.chapterId??"",parts,total,complete,ready:parts.filter(p=>p.status==="ready").length};
 });
}

export const chapterAudioPreviewRequest=z.object({projectId:z.string().uuid(),chapterId:z.string().uuid(),speaker:narrationRequest.shape.speaker}).strict();
export const chapterAudioQueueRequest=chapterAudioPreviewRequest.extend({sceneId:z.string().uuid(),snapshot:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
