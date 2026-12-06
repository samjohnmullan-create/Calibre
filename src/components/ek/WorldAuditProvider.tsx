import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {useReviewQueue} from "./ReviewQueue";
import {checkWorldAudit,planWorldAudit,runWorldAuditBatch} from "@/lib/ek/ai/world-audit.functions";
import type {AuditFinding} from "@/lib/ek/world-audit";
import {changedAuditBatches,type AuditBatchInfo,type AuditMode,type AuditVersion} from "@/lib/ek/world-audit-reasoning";

type Check={findings:AuditFinding[];counts:Record<string,number>;checkedAt:string;snapshot:string};
type Plan={snapshot:string;sources:number;versions:AuditVersion[];batches:AuditBatchInfo[];excludedSecretEntries:number;mode:AuditMode;includeSecret:boolean;changesOnly:boolean;selected:number[];completed:number[];findings:AuditFinding[];discarded:number};
type Decision="intentional"|"dismissed"|"resolved";
type AuditHistory={date:string;mode:string;checked:number;findings:number;scope?:string};
type Saved={history:AuditHistory[];decisions:Record<string,Decision>;baselines:Record<string,AuditVersion[]>};
const empty=():Saved=>({history:[],decisions:{},baselines:{}});
function load(key:string):Saved{
 try{const v=JSON.parse(localStorage.getItem(key)??"null");if(!v||typeof v!=="object")return empty();
 const history=Array.isArray(v.history)?v.history.filter((h:any)=>h&&typeof h.date==="string"&&typeof h.mode==="string"&&typeof h.checked==="number"&&typeof h.findings==="number").slice(0,20):[];
 const decisions=Object.fromEntries(Object.entries(v.decisions??{}).filter(([id,d])=>/^[a-f0-9]{64}$/.test(id)&&["intentional","dismissed","resolved"].includes(String(d)))) as Saved["decisions"];
 const baselines:Saved["baselines"]={};for(const [k,items] of Object.entries(v.baselines??{}))if(Array.isArray(items)&&["deep:false","deep:true","continuity:false","continuity:true"].includes(k))baselines[k]=items.filter((item:any)=>item&&typeof item.id==="string"&&typeof item.version==="string"&&/^[a-f0-9]{64}$/.test(item.version));
 return {history,decisions,baselines};
 }catch{return empty();}
}
const baselineKey=(p:{mode:AuditMode;includeSecret:boolean})=>p.mode+":"+p.includeSecret;
type AuditContext={ready:boolean;busy:"check"|"plan"|"run"|null;stopRequested:boolean;currentBatch:number|null;error:string;check:Check|null;plan:Plan|null;saved:Saved;quick:()=>Promise<void>;prepare:(mode:AuditMode,includeSecret:boolean,changesOnly:boolean)=>Promise<void>;run:(limit:number)=>Promise<void>;stop:()=>void;decide:(id:string,decision:Decision|"open")=>void;clearHistory:()=>void};
const Context=createContext<AuditContext|null>(null);
export function useWorldAudit(){return useContext(Context);}
export function WorldAuditProvider({projectId,canEdit,children}:{projectId:string;canEdit:boolean;children:ReactNode}){
 const {owner}=useReviewQueue();
 // Do not retain private audit findings across project changes, account changes, or role loss.
 return <AuditSession key={projectId+":"+(owner??"none")+":"+canEdit} projectId={projectId} owner={owner} canEdit={canEdit}>{children}</AuditSession>;
}
function AuditSession({projectId,owner,canEdit,children}:{projectId:string;owner:string|null;canEdit:boolean;children:ReactNode}){
 const ready=!!owner&&canEdit,storageKey="calibre:world-audit:v1:"+owner+":"+projectId;
 const checkFn=useServerFn(checkWorldAudit),planFn=useServerFn(planWorldAudit),runFn=useServerFn(runWorldAuditBatch),qc=useQueryClient();
 const [saved,setSaved]=useState<Saved>(empty),[check,setCheck]=useState<Check|null>(null),[plan,setPlan]=useState<Plan|null>(null);
 const [busy,setBusy]=useState<AuditContext["busy"]>(null),[error,setError]=useState(""),[currentBatch,setCurrentBatch]=useState<number|null>(null),[stopRequested,setStopRequested]=useState(false);
 const active=useRef(false),locked=useRef(false),stopRef=useRef(false),savedRef=useRef<Saved>(empty());
 useEffect(()=>{active.current=true;if(ready){savedRef.current=load(storageKey);setSaved(savedRef.current);}return()=>{active.current=false;stopRef.current=true;};},[ready,storageKey]);
 function persist(update:(s:Saved)=>Saved){if(!active.current||!ready)return;const next=update(savedRef.current);savedRef.current=next;setSaved(next);try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}}
 function append(h:AuditHistory,baseline?:{key:string;versions:AuditVersion[]}){persist(s=>({...s,history:[h,...s.history].slice(0,20),baselines:baseline?{...s.baselines,[baseline.key]:baseline.versions}:s.baselines}));}
 function begin(kind:NonNullable<AuditContext["busy"]>){if(!ready||!active.current||locked.current)return false;locked.current=true;stopRef.current=false;setStopRequested(false);setError("");setBusy(kind);return true;}
 function end(){locked.current=false;if(active.current){setBusy(null);setCurrentBatch(null);setStopRequested(false);}}
 async function quick(){
  if(!begin("check"))return;
  try{const r=await checkFn({data:{projectId}});if(!active.current)return;if(!r.ok){setError(r.error);return;}setCheck(r);append({date:r.checkedAt,mode:"Quick check",checked:Object.values(r.counts).reduce((a,b)=>a+b,0),findings:r.findings.length});}
  catch{if(active.current)setError("The quick check could not finish. The prior report, if any, is unchanged.");}finally{end();}
 }
 async function prepare(mode:AuditMode,includeSecret:boolean,changesOnly:boolean){
  if(!begin("plan"))return;
  try{const r=await planFn({data:{projectId,mode,includeSecret}});if(!active.current)return;if(!r.ok){setError(r.error);return;}
   const previous=savedRef.current.baselines[baselineKey({mode,includeSecret})],selected=changesOnly?changedAuditBatches(r.batches,r.versions,previous):r.batches.map(b=>b.index);
   const next:Plan={...r,mode,includeSecret,changesOnly,selected,completed:[],findings:[],discarded:0};setPlan(next);
   if(changesOnly&&!selected.length&&previous)append({date:new Date().toISOString(),mode:"Changes only",checked:0,findings:0,scope:"No changed sources; earlier audit remains the baseline."});
  }catch{if(active.current)setError("The review plan could not be loaded.");}finally{end();}
 }
 async function run(limit:number){
  if(!plan||!Number.isInteger(limit)||limit<1||limit>20||!begin("run"))return;
  let current:Plan={...plan};const todo=current.selected.filter(i=>!current.completed.includes(i)).slice(0,limit);
  try{
   for(const batch of todo){
    if(!active.current||stopRef.current)break;
    setCurrentBatch(batch);
    const r=await runFn({data:{projectId,mode:current.mode,includeSecret:current.includeSecret,snapshot:current.snapshot,batch}});
    if(!active.current)break;
    if(!r.ok){setError(r.error);break;}
    if(r.snapshot!==current.snapshot||r.batch!==batch){setError("Unexpected audit result; no further batches were started.");break;}
    const merged=new Map(current.findings.map(f=>[f.id,f]));for(const f of r.findings)merged.set(f.id,f);
    current={...current,completed:[...current.completed,batch],findings:[...merged.values()],discarded:current.discarded+r.discarded};setPlan(current);
   }
   if(active.current&&current.selected.length>0&&current.completed.length===current.selected.length&&plan.completed.length<current.selected.length){
    append({date:new Date().toISOString(),mode:current.changesOnly?"Changes only":current.mode==="deep"?"Deep audit":"Continuity review",checked:current.completed.length,findings:current.findings.length,scope:"Completed selected batches; interpretive candidates only."},{key:baselineKey(current),versions:current.versions});
   }
  }catch{if(active.current)setError("The connection was interrupted. Completed batches remain visible. Verify Spark activity and coin balance before retrying the interrupted batch.");}
  finally{if(active.current)void qc.invalidateQueries();end();}
 }
 function stop(){if(busy==="run"){stopRef.current=true;setStopRequested(true);}}
 function decide(id:string,decision:Decision|"open"){if(!/^[a-f0-9]{64}$/.test(id))return;persist(s=>{const decisions={...s.decisions};if(decision==="open")delete decisions[id];else decisions[id]=decision;return {...s,decisions};});}
 function clearHistory(){persist(()=>empty());}
 return <Context.Provider value={{ready,busy,error,currentBatch,stopRequested,check,plan,saved,quick,prepare,run,stop,decide,clearHistory}}>{children}</Context.Provider>;
}
