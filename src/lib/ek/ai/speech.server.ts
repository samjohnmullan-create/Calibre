import {speechRequest,type VoiceProfile} from "@/lib/ek/character-voice";
export type PreparedSpeech=ReturnType<typeof speechRequest>;
export type SpeechResult={ok:true;audio:string;mime:"audio/mpeg"}|{ok:false;error:string};
export type SpeechPreparation={ok:true;payload:PreparedSpeech}|{ok:false;error:string};
/** Validate before reserving coins. Prepared requests contain neither credentials nor user tokens. */
export async function prepareSpeech(profile:VoiceProfile,text:string,validate=async(p:VoiceProfile)=>(await import("./speech-catalog.server")).validateCatalogVoice(p)):Promise<SpeechPreparation>{
 try{if(!await validate(profile))return {ok:false,error:"This voice is not currently published for the selected model."};}
 catch{return {ok:false,error:"Speech catalog unavailable. Try an existing voice."};}
 try{return {ok:true,payload:speechRequest(profile,text)};}
 catch(e){return {ok:false,error:e instanceof Error?e.message:"Invalid speech settings."};}
}
/** One provider call, no billing or retry. A durable caller MUST reserve a charge atomically first. */
export async function executePreparedSpeech(payload:PreparedSpeech,key:string,send:typeof fetch=fetch):Promise<SpeechResult>{
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 try{
  if(!key.trim())return {ok:false,error:"OpenRouter speech is not configured."};
  const r=await send("https://openrouter.ai/api/v1/audio/speech",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Spark"},body:JSON.stringify(payload),signal:AbortSignal.timeout(55000)});
  if(!r.ok){await r.body?.cancel();return {ok:false,error:"Speech provider declined the sample (HTTP "+r.status+"). Try another voice or model."};}
  const mime=(r.headers.get("content-type")??"").split(";")[0].trim().toLowerCase();
  if(!["audio/mpeg","audio/mp3","application/octet-stream"].includes(mime)||!r.body){await r.body?.cancel();return {ok:false,error:"Speech provider returned an unsupported audio format."};}
  reader=r.body.getReader();const parts:Uint8Array[]=[];let size=0;
  while(true){const item=await reader.read();if(item.done)break;size+=item.value.length;if(size>1500000)return {ok:false,error:"Voice sample exceeded the audition size limit."};parts.push(item.value);}
  const audio=Buffer.concat(parts);
  if(audio.length<4||!(audio.subarray(0,3).toString()==="ID3"||(audio[0]===255&&(audio[1]!&224)===224)))return {ok:false,error:"Speech provider did not return a valid MP3 sample."};
  return {ok:true,audio:audio.toString("base64"),mime:"audio/mpeg"};
 }catch{return {ok:false,error:"Voice audition could not finish. Please try again."};}
 finally{await reader?.cancel().catch(()=>{});}
}
export async function synthesizeSpeech(userId:string,profile:VoiceProfile,text:string){
 const key=process.env.OPENROUTER_API_KEY?.trim();
 if(!key)return {ok:false as const,error:"OpenRouter speech is not configured. No coins charged."};
 const prepared=await prepareSpeech(profile,text);
 if(!prepared.ok)return prepared;
 const {charged}=await import("./coins.server");
 return charged(userId,"write",()=>executePreparedSpeech(prepared.payload,key));
}
