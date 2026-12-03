import {speechRequest,type VoiceProfile} from "@/lib/ek/character-voice";
export async function synthesizeSpeech(userId:string,profile:VoiceProfile,text:string){
 const key=process.env.OPENROUTER_API_KEY?.trim();
 if(!key)return {ok:false as const,error:"OpenRouter speech is not configured. No coins charged."};
  try{if(!await (await import("./speech-catalog.server")).validateCatalogVoice(profile))return {ok:false as const,error:"This voice is not currently published for the selected model."};}catch{return {ok:false as const,error:"Speech catalog unavailable. Try an existing voice."};}
  let payload:ReturnType<typeof speechRequest>;
  try{payload=speechRequest(profile,text);}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Invalid speech settings."};}
  const {charged}=await import("./coins.server");
  return charged(userId,"write",async()=>{
   try{
    const r=await fetch("https://openrouter.ai/api/v1/audio/speech",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Spark"},body:JSON.stringify(payload),signal:AbortSignal.timeout(55000)});
    if(!r.ok){await r.body?.cancel();return {ok:false as const,error:"Speech provider declined the sample (HTTP "+r.status+"). Try another voice or model."};}
    const mime=(r.headers.get("content-type")??"").split(";")[0].trim().toLowerCase();
    if(!["audio/mpeg","audio/mp3","application/octet-stream"].includes(mime)||!r.body)return {ok:false as const,error:"Speech provider returned an unsupported audio format."};
    const reader=r.body.getReader(),parts:Uint8Array[]=[];let size=0;
    while(true){const item=await reader.read();if(item.done)break;size+=item.value.length;if(size>1500000){await reader.cancel();return {ok:false as const,error:"Voice sample exceeded the audition size limit."};}parts.push(item.value);}
    const audio=Buffer.concat(parts);
    if(audio.length<4||!(audio.subarray(0,3).toString()==="ID3"||(audio[0]===255&&(audio[1]!&224)===224)))return {ok:false as const,error:"Speech provider did not return a valid MP3 sample."};
    return {ok:true as const,audio:audio.toString("base64"),mime:"audio/mpeg" as const};
   }catch{return {ok:false as const,error:"Voice audition could not finish. Please try again."};}
  });
}
