import {createContext,useContext,useEffect,useState,useSyncExternalStore,type ReactNode} from "react";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {createReviewQueue} from "@/lib/ek/review-queue";
import {supabase} from "@/integrations/supabase/client";
const Context=createContext<ReturnType<typeof createReviewQueue>|null>(null);
export function ReviewQueueProvider({children,watchAuth=true}:{children:ReactNode;watchAuth?:boolean}){
 const [queue]=useState(createReviewQueue);
 useEffect(()=>{
 if(!watchAuth)return;
 let owner:string|null|undefined;
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
 const next=session?.user.id??null;
 if(event==="SIGNED_OUT"||(owner!==undefined&&owner!==next))queue.reset();
 owner=next;
 });
 return ()=>subscription.unsubscribe();
 },[queue,watchAuth]);
 return <Context.Provider value={queue}>{children}</Context.Provider>;
}
export function useReviewQueue(){
 const queue=useContext(Context);
 if(!queue)throw new Error("ReviewQueueProvider is required");
 const jobs=useSyncExternalStore(queue.subscribe,queue.getSnapshot,queue.getServerSnapshot);
 return {queue,jobs};
}
export function ReviewQueueBar({projectId}:{projectId:string}){
 const {queue,jobs}=useReviewQueue();
 const [expanded,setExpanded]=useState(false);
 const current=jobs.filter(j=>j.projectId===projectId);
 if(!current.length)return null;
 const running=current.filter(j=>j.status==="running").length,ready=current.filter(j=>j.status==="ready").length,failed=current.length-running-ready;
 return <div className="shrink-0 border-b bg-background px-3 py-1.5 text-xs">
 <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
 <span aria-live="polite" className="min-w-0 font-medium">Spark reviews · {running} running · {ready} ready{failed?" · "+failed+" failed":""}</span><span className="shrink-0 text-primary">{expanded?"Hide":"View"}</span>
 </button>
 {expanded&&<div className="mt-2 max-h-48 space-y-2 overflow-y-auto">{current.map(j=><div key={j.id} className="flex flex-wrap items-center gap-2 rounded border p-2"><div className="min-w-0 flex-1"><div className="truncate font-medium">{j.name}</div><div className="text-muted-foreground">{j.status==="running"?"Reviewing…":j.status==="ready"?"Ready for approval":j.error??"Failed"}</div></div><Button asChild size="sm" variant="outline"><Link to="/p/$projectId/lore/$entryId" params={{projectId:j.projectId,entryId:j.entryId}} onClick={()=>setExpanded(false)}>Open entry</Link></Button>{j.status!=="running"&&<Button size="sm" variant="ghost" onClick={()=>{if(j.status==="failed"||window.confirm("Discard this unapplied review?"))queue.clear(j.id);}}>Discard</Button>}</div>)}</div>}
 </div>;
}
