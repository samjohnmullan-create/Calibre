import {useRef,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {discardAtlasMapJobs} from "@/lib/ek/ai/atlas-map-queue.functions";
import {atlasMapJobsKey,type AtlasMapQueue} from "@/lib/ek/atlas-map-queue";
import type {AtlasGenerationRemoval} from "@/lib/ek/atlas-generation-history";
export function useAtlasGenerationDeletion(projectId:string,owner:string|null){
 const run=useServerFn(discardAtlasMapJobs),qc=useQueryClient(),[removing,setRemoving]=useState<string|null>(null);
 const scope=JSON.stringify([owner,projectId]),current=useRef(scope);current.current=scope;
 const active=useRef<string|null>(null);
 async function remove(target:AtlasGenerationRemoval){
  if(!owner||active.current===scope)return null;
  const message=target.kind==="failed"?"Clear all settled failed Atlas generations in this world? Completed generations, saved maps and lore will not be changed.":"Delete this generation from history? Any imported map stays intact. Completed preview artwork will no longer be available in the queue.";
  if(!window.confirm(message))return null;
  active.current=scope;setRemoving(target.kind==="one"?target.id:"failed");
  const key=atlasMapJobsKey(owner,projectId);
  try{
   const r=await run({data:{projectId,target}});
   if(!r.ok)throw Error(r.error);
   qc.setQueryData<AtlasMapQueue>(key,old=>old?{...old,jobs:old.jobs.filter(j=>!r.ids.includes(j.id))}:old);
   void qc.invalidateQueries({queryKey:key});
   return current.current===scope?r.ids:null;
  }finally{if(active.current===scope)active.current=null;if(current.current===scope)setRemoving(null);}
 }
 return {remove,removing:active.current===scope?removing:null};
}
