/** Author-reviewed audio assembly inputs shared by the browser and MCP.
 * No account token, signed URL, or raw storage path may enter a plan. */
import {z} from "zod";
import {BOOK_MAX_BYTES,BOOK_MAX_FILES} from "./audiobook-assembly";
import {parseWorldAudioName,WORLD_AUDIO_LIMIT} from "./world-audio";
export const libraryFilename=z.string().max(200).refine(v=>!!parseWorldAudioName(v),"Choose an exact private library filename.");
export const audioFileDigest=z.string().regex(/^[a-f0-9]{64}$/);
export const bookAudioPlanSchema=z.object({
 version:z.literal(1),projectId:z.string().uuid(),bookId:z.string().uuid(),title:z.string().max(200),
 chapters:z.array(z.object({id:z.string().uuid(),title:z.string().max(200),updatedAt:z.string().datetime({offset:true}),filename:libraryFilename,size:z.number().int().min(4).max(WORLD_AUDIO_LIMIT),sha256:audioFileDigest}).strict()).min(1).max(BOOK_MAX_FILES)
}).strict().refine(p=>new Set(p.chapters.map(c=>c.id)).size===p.chapters.length&&new Set(p.chapters.map(c=>c.filename)).size===p.chapters.length,"Choose distinct chapters and recordings.").refine(p=>p.chapters.reduce((n,c)=>n+c.size,0)<=BOOK_MAX_BYTES,"Audiobook exceeds 128 MB.");
export type BookAudioPlan=z.infer<typeof bookAudioPlanSchema>;
export function parseBookAudioPlan(raw:string,projectId:string){
 if(raw.length>40000)throw Error("Audiobook plan is too large.");
 const p=bookAudioPlanSchema.parse(JSON.parse(raw));if(p.projectId!==projectId)throw Error("This audiobook plan belongs to another world.");return p;
}
export function reviewBookAudioOrder(plan:BookAudioPlan,chapters:readonly {id:string;title:string;updated_at:string}[]){
 const start=chapters.findIndex(c=>c.id===plan.chapters[0]?.id);
 if(start<0||plan.chapters.some((c,i)=>{const row=chapters[start+i];return !row||row.id!==c.id||row.title!==c.title||Date.parse(row.updated_at)!==Date.parse(c.updatedAt);}))throw Error("Chapter order or saved content changed. Prepare a fresh audiobook plan.");
 return {start:start+1,end:start+plan.chapters.length};
}
