import {GatewayError,structuredReasoning} from "./seed.server";
export async function requestCharacterReply(model:string,instructions:string,content:string){
 const key=process.env.OPENROUTER_API_KEY?.trim();
 if(!key)throw new GatewayError(503,"OpenRouter is not configured.");
 const start=Date.now(),reasoning=structuredReasoning(model);
 let r:Response;
 try{r=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Spark"},body:JSON.stringify({model,messages:[{role:"system",content:instructions},{role:"user",content}],max_tokens:2000,...(reasoning?{reasoning}:{})}),signal:AbortSignal.timeout(85000)});}catch{throw new GatewayError(504,"The selected chat model timed out. Try another model.");}
 if(!r.ok){await r.body?.cancel();throw new GatewayError(r.status,"Selected chat model unavailable (HTTP "+r.status+"). Try another model.");}
 const result=await r.json().catch(()=>null),choice=result?.choices?.[0],reply=choice?.message?.content;
 if(choice?.message?.refusal||choice?.finish_reason==="content_filter"||typeof reply!=="string"||!reply.trim())throw new GatewayError(422,"The selected model returned no usable reply.");
 if(choice?.finish_reason==="length")throw new GatewayError(422,"The model reached its reply limit. Try another model or a shorter question.");
 return {reply:reply.trim().slice(0,2000),model:typeof result.model==="string"?result.model.slice(0,160):model,elapsedMs:Date.now()-start};
}
