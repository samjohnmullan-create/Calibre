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

/** Author plan, not canon. For ordinary prose only disclose planted setups and the current chapter's intended payoff. */
export function chapterStoryThreads(rows:readonly {text:string}[],chapters:readonly {id:string;title:string;sort_order:number}[],currentId:string,excluded:readonly string[],allowedCharacters:readonly string[],continuity=false){
 const current=chapters.find(c=>c.id===currentId);if(!current)return [];
 const denied=new Set(excluded),allowed=new Set(allowedCharacters);
 const result=[];
 for(const row of rows){const t=readStoryThread(row.text);if(!t||t.characterId&&(denied.has(t.characterId)||!allowed.has(t.characterId)))continue;
 const setup=chapters.find(c=>c.id===t.setupChapter),payoff=chapters.find(c=>c.id===t.payoffChapter);
 if((t.setupChapter&&!setup)||(t.payoffChapter&&!payoff))continue;
 const currentPayoff=payoff?.id===currentId,visibleSetup=setup&&setup.sort_order<=current.sort_order;
 if(!continuity&&!visibleSetup&&!currentPayoff)continue;
 if(!continuity&&payoff&&payoff.sort_order<current.sort_order&&t.status==="resolved")continue;
 result.push({kind:t.kind,title:t.title,characterId:t.characterId,status:t.status,setupChapter:setup?.title,setup:visibleSetup||continuity?t.setup.slice(0,500):undefined,development:currentPayoff||continuity?t.development.slice(0,500):undefined,payoffChapter:currentPayoff||continuity?payoff?.title:undefined,payoff:currentPayoff||continuity?t.payoff.slice(0,500):undefined,currentPayoff});
 }
 return result.sort((a,b)=>Number(b.currentPayoff)-Number(a.currentPayoff)).slice(0,20);
}
