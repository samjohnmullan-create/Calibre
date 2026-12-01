import type { LoreReview, ReviewSubject } from "./lore-review";
type ReviewResult={ok:true;review:LoreReview}|{ok:false;error:string};
export type ReviewJob={id:number;projectId:string;entryId:string;name:string;snapshot:string;startedAt:number;status:"running"|"ready"|"failed";review?:LoreReview;error?:string};
const empty:readonly ReviewJob[]=[];
function canonical(value:unknown):unknown {
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));
 return value;
}
export function reviewSnapshot(subject:ReviewSubject){
 return JSON.stringify(canonical({name:subject.name,type:subject.type,summary:subject.summary??"",properties:subject.properties,body:subject.body}));
}
export function createReviewQueue(){
 let jobs:readonly ReviewJob[]=empty,sequence=0;
 const listeners=new Set<()=>void>();
 const publish=(next:readonly ReviewJob[])=>{jobs=next;listeners.forEach(fn=>fn());};
 return {
 subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn);};},
 getSnapshot:()=>jobs,
 getServerSnapshot:()=>empty,
 clear:(id:number)=>{if(jobs.some(j=>j.id===id&&j.status==="running"))return;publish(jobs.filter(j=>j.id!==id));},
 reset:()=>publish(empty),
 start:(input:Pick<ReviewJob,"projectId"|"entryId"|"name"|"snapshot">,run:()=>Promise<ReviewResult>):string|null=>{
 const old=jobs.find(j=>j.projectId===input.projectId&&j.entryId===input.entryId);
 if(old?.status==="running")return "A review is already running for this entry.";
 if(old?.status==="ready")return "Open or discard the completed review first.";
 if(jobs.filter(j=>j.status==="running").length>=3)return "Three reviews are already running.";
 if(jobs.length>=20&&!old)return "The review queue is full. Apply or discard a finished review first.";
 const job:ReviewJob={...input,id:++sequence,startedAt:Date.now(),status:"running"};
 publish([...jobs.filter(j=>j.id!==old?.id),job]);
 const finish=(patch:Partial<ReviewJob>)=>{if(jobs.some(j=>j.id===job.id))publish(jobs.map(j=>j.id===job.id?{...j,...patch}:j));};
 void Promise.resolve().then(run).then(result=>{
 if(result.ok)finish({status:"ready",review:result.review});
 else finish({status:"failed",error:result.error});
 }).catch(e=>finish({status:"failed",error:e instanceof Error?e.message:"The review request failed."}));
 return null;
 }
 };
}
