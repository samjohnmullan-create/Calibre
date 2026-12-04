import {z} from "zod";
import type {StoryThread} from "./story-tracker";
export type ManuscriptChapter={id:string;title:string;summary:string|null;word_count:number;status:string;sort_order:number;year:number|null;pov_character_id:string|null;location_id:string|null};
export type TrackedThread={id:string;value:StoryThread};
export type PlanningFlag={threadId:string;title:string;kind:"missing-setup"|"missing-payoff"|"invalid-order"|"unresolved-final"|"missing-reference";detail:string;chapterId?:string};
export function manuscriptOverview(chapters:readonly ManuscriptChapter[],threads:readonly TrackedThread[]){
 const ordered=[...chapters].sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id)),byId=new Map(ordered.map((c,i)=>[c.id,{...c,index:i}]));
 const written=ordered.filter(c=>c.word_count>0),total=written.reduce((n,c)=>n+c.word_count,0),lengths=written.map(c=>c.word_count).sort((a,b)=>a-b);
 const median=lengths.length?(lengths[Math.floor((lengths.length-1)/2)]!+lengths[Math.floor(lengths.length/2)]!)/2:0;
 const flags:PlanningFlag[]=[];
 for(const {id,value:t} of threads){
 const setup=byId.get(t.setupChapter??""),payoff=byId.get(t.payoffChapter??"");
 const add=(kind:PlanningFlag["kind"],detail:string,chapterId?:string)=>flags.push({threadId:id,title:t.title,kind,detail,chapterId});
 if(t.setupChapter&&!setup||t.payoffChapter&&!payoff)add("missing-reference","A linked chapter is no longer in this manuscript.");
 if(!t.setupChapter&&t.status!=="resolved")add("missing-setup","No starting chapter assigned.");
 if(!t.payoffChapter&&t.status!=="resolved")add("missing-payoff","No payoff chapter assigned.");
 if(setup&&payoff&&payoff.index<setup.index)add("invalid-order","Payoff precedes its setup in manuscript order; check if intentional.",payoff.id);
 if(payoff?.status==="complete"&&t.status!=="resolved")add("unresolved-final","Payoff chapter is marked final but the story record is unresolved.",payoff.id);
 }
 const timeline=ordered.slice(1).flatMap((c,i)=>{const previous=ordered[i]!;return c.year!=null&&previous.year!=null&&c.year<previous.year?[{chapterId:c.id,previousTitle:previous.title,title:c.title,from:previous.year,to:c.year}]:[];});
 const chaptersWithPlans=ordered.map(c=>({...c,setupCount:threads.filter(t=>t.value.setupChapter===c.id).length,payoffCount:threads.filter(t=>t.value.payoffChapter===c.id).length,lengthSignal:c.word_count>0&&written.length>=3&&median>0?(c.word_count<median*.5?"short":c.word_count>median*1.8?"long":null):null}));
 return {total,median,written:written.length,final:ordered.filter(c=>c.status==="complete").length,flags,timeline,chapters:chaptersWithPlans};
}
export const MANUSCRIPT_REVIEW_LIMIT=6;
export const MANUSCRIPT_EXCERPT_CHARS=3000;
export const manuscriptReviewInput=z.object({projectId:z.string().uuid(),bookId:z.string().uuid(),chapterIds:z.array(z.string().uuid()).min(1).max(MANUSCRIPT_REVIEW_LIMIT).refine(ids=>new Set(ids).size===ids.length),focus:z.enum(["continuity","pacing","character","foreshadowing"]),direction:z.string().trim().max(1000)}).strict();
export const manuscriptFindingsSchema=z.object({findings:z.array(z.object({kind:z.enum(["continuity","pacing","character","foreshadowing"]),title:z.string().trim().min(1).max(150),observation:z.string().trim().min(1).max(1000),suggestion:z.string().trim().max(800),evidence:z.array(z.object({chapterId:z.string().uuid(),quote:z.string().trim().min(12).max(280)}).strict()).min(1).max(3)}).strict()).max(8)}).strict();
export type ManuscriptFinding=z.infer<typeof manuscriptFindingsSchema>["findings"][number];
type Source={id:string;title:string;content_text:string;summary?:string|null;year?:number|null;word_count?:number};
export function manuscriptExcerpts(rows:readonly Source[]){return rows.map(c=>{const raw=c.content_text??"",chars=Array.from(raw),limit=MANUSCRIPT_EXCERPT_CHARS;const excerpts=chars.length<=limit?[raw]:[chars.slice(0,limit/2).join(""),chars.slice(-limit/2).join("")];return {id:c.id,title:c.title.slice(0,200),year:c.year,wordCount:c.word_count,summary:(c.summary??"").slice(0,400),excerpts,partial:chars.length>limit};});}
const normalize=(s:string)=>s.normalize("NFC").replace(/\s+/gu," ").trim();
export function verifyManuscriptFindings(findings:readonly ManuscriptFinding[],sources:ReturnType<typeof manuscriptExcerpts>){
 return findings.filter(f=>f.evidence.every(e=>{const c=sources.find(s=>s.id===e.chapterId);return c?.excerpts.some(x=>normalize(x).includes(normalize(e.quote)));}));
}
