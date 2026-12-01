import { supabase } from "@/integrations/supabase/client";
import type { OffspringInput,OffspringResult } from "@/lib/ek/offspring-draft";
export async function requestOffspringDraft(input:OffspringInput):Promise<OffspringResult>{
 const {data:{session}}=await supabase.auth.getSession();
 if(!session)return {ok:false,error:"Sign in again before generating."};
 const res=await fetch("/api/draft-species",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token,"X-Calibre-Draft":"offspring"},body:JSON.stringify(input)});
 if(!res.ok||!res.body||!res.headers.get("Content-Type")?.includes("application/x-ndjson")){
  const data=await res.json().catch(()=>null);return {ok:false,error:typeof data?.error==="string"?data.error:"Could not start the offspring draft."};
 }
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buffer="";
 try{for(;;){const part=await reader.read();if(part.done)break;buffer+=part.value;let i=buffer.indexOf("\n");while(i!==-1){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);if(line){const event=JSON.parse(line);if(event.type==="result")return event.result as OffspringResult;}i=buffer.indexOf("\n");}}}
 finally{await reader.cancel().catch(()=>{});}
 return {ok:false,error:"The connection closed before the draft completed."};
}
