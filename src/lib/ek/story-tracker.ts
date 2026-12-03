import {z} from "zod";
import {isCanonical} from "./canon-status";
import type {LoreEntry} from "./api";
export const STORY_TRACKER_ORDER=-2147483647;
export const storyThreadSchema=z.object({kind:z.enum(["arc","thread","foreshadowing"]),title:z.string().trim().min(1).max(160),characterId:z.string().uuid().optional(),setup:z.string().max(2000),development:z.string().max(2000),payoff:z.string().max(2000),setupChapter:z.string().uuid().optional(),payoffChapter:z.string().uuid().optional(),status:z.enum(["planned","planted","developing","resolved"])}).strict();
export type StoryThread=z.infer<typeof storyThreadSchema>;
export function readStoryThread(raw:string):StoryThread|null{try{return storyThreadSchema.parse(JSON.parse(raw));}catch{return null;}}
export const blankThread:StoryThread={kind:"thread",title:"",setup:"",development:"",payoff:"",status:"planned"};
export function worldBible(title:string,entries:readonly LoreEntry[],projectId:string,selected:readonly string[],chapters:readonly {title:string;summary:string|null}[],threads:readonly StoryThread[]){
 const visible=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties)&&selected.includes(e.id)).sort((a,b)=>a.type.localeCompare(b.type)||a.name.localeCompare(b.name));
 const lines=["# "+title+" — Story bible","","Author planning notes and selected established lore. Secret and noncanonical lore entries omitted.","","## Chapter outline",...chapters.flatMap((c,i)=>["### "+(i+1)+". "+c.title,c.summary??"",""]),"## Character arcs and plot threads",...threads.flatMap(t=>["### "+t.title+" ("+t.kind+" · "+t.status+")","Setup: "+t.setup,"Development: "+t.development,"Payoff: "+t.payoff,""]),"## Selected canonical lore"];
 for(const e of visible){lines.push("### "+e.name+" ("+e.type+")",e.summary??"");const props=Array.isArray(e.properties)?e.properties:[];for(const p of props){if(p&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"&&!p.key.startsWith("_")&&!/secret|private|memory|spoiler/i.test(p.key))lines.push("- "+p.key+": "+p.value.slice(0,1500));}lines.push("");}
 return lines.join("\n");
}
