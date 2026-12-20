import {getAtlasEdit} from "./atlas-map-queue.functions";
import {loadQueuedMapImage,queueAtlasMap} from "./map-gen-client";

export type EditAction={id?:string;label:string;basis:string};
export async function fingerprintEdit(form:FormData,basis:string){
 const fields:Array<[string,string]>=[];
 form.forEach((v,k)=>{if(typeof v==="string")fields.push([k,v]);});
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([basis,fields.sort(([a],[b])=>a.localeCompare(b))])));
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
}
export async function runAtlasEdit(form:FormData,action:EditAction){
 const fingerprint=await fingerprintEdit(form,action.basis);
 if(action.id){
  const result=await getAtlasEdit({data:{projectId:String(form.get("project_id")),id:action.id}});
  if(!result||result.edit.mapId!==form.get("map_id")||result.edit.fingerprint!==fingerprint)
   throw Error("This draft needs the same map, area, settings and geography. Restore them or download the raw image in Spark Activity. No coins were spent.");
  return loadQueuedMapImage(result.url,result.maxBytes,result.mime);
 }
 form.set("edit_job",crypto.randomUUID());
 form.set("edit_label",action.label);
 form.set("edit_fingerprint",fingerprint);
 try{await queueAtlasMap(form);}
 catch(e){throw Error((e instanceof Error?e.message:"Submission unconfirmed.")+" Check Spark Activity before submitting again.");}
 return "";
}
