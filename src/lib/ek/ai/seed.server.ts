import { z } from "zod";
import {LORE_REVIEW_MODELS} from "@/lib/ek/lore-review";

export const seedSchema = z.object({
  name: z.string(),
  summary: z.string(),
  properties: z.array(z.object({ key: z.string(), value: z.string() })),
  rationale: z.string(),
});
export type SeedSuggestion = z.infer<typeof seedSchema>;
export class GatewayError extends Error { constructor(public status: number, message: string, readonly kind?: "output-limit") { super(message); } }

export const STRUCTURED_TEXT_MODELS={low:"deepseek/deepseek-v4.1-flash",medium:"minimax/minimax-m3.1-flash"} as const;
export const STRUCTURED_VISION_MODEL="google/gemini-3.8-flash";
// Translate inherited Lovable task-model labels only at this server boundary. Keep
// existing Spark pricing and task routing, and do not change the story streaming API.
export function structuredModel(model:string,effort:"low"|"medium",hasImage:boolean):string{
 if(hasImage)return STRUCTURED_VISION_MODEL;
 if(LORE_REVIEW_MODELS.some(m=>m.id===model))return model;
 return STRUCTURED_TEXT_MODELS[effort];
}
export function structuredReasoning(model:string):{enabled?:boolean;effort?:"low"|"medium";exclude?:boolean}|undefined {
 if(model===STRUCTURED_TEXT_MODELS.low)return {enabled:false};
 if(model==="minimax/minimax-m3.1-flash"||model==="z-ai/glm-5.3-flash")return {effort:"low",exclude:true};
 if(model==="moonshotai/kimi-k3.1-pro")return {effort:"medium",exclude:true};
 return undefined;
}
export async function suggestSeed(input: { prompt: string; imageDataUrl: string | null; model?: string; effort?: "low" | "medium" }): Promise<SeedSuggestion> {
  return runStructured(seedSchema,
    "You are a worldbuilding assistant for a fictional map. Propose ONE new place that fits the surrounding world, the visible terrain in the map crop, and the existing names' linguistic style. " +
    "Never reuse an existing name. Summary: 1-3 evocative sentences. Properties: fill the requested property keys with short plausible values (use an empty string if unknowable). Rationale: one sentence on why it fits what you see.",
    input.prompt, input.imageDataUrl, input.model, input.effort);
}
function statusError(status:number):GatewayError{
 if(status===401)return new GatewayError(401,"OpenRouter rejected Calibre’s API key. Check the server configuration.");
 if(status===402)return new GatewayError(402,"OpenRouter credits are unavailable.");
 if(status===403)return new GatewayError(403,"OpenRouter refused access to the selected model.");
 if(status===429)return new GatewayError(429,"The OpenRouter model is busy. Try again shortly.");
 if([400,404,422].includes(status))return new GatewayError(status,"No available OpenRouter provider accepted this structured request.");
 return new GatewayError(status,"The OpenRouter request failed.");
}
/** Shared structured Spark actions use the same server-only OpenRouter key as Species Creator.
 * No automatic retry on refusal, timeout, partial output or billing failures. */
export async function runStructured<T extends z.ZodTypeAny>(schema:T,instructions:string,text:string,imageDataUrl:string|readonly string[]|null,model=STRUCTURED_TEXT_MODELS.low as string,effort:"low"|"medium"="low",options?:{maxTokens?:number;label?:string;visionModel?:string;reasoningEffort?:"minimal"|"low"}):Promise<z.infer<T>>{
 const apiKey=process.env.OPENROUTER_API_KEY?.trim();
 if(!apiKey)throw new GatewayError(503,"Calibre's server has no OpenRouter API key configured.");
 const images=typeof imageDataUrl==="string"?(imageDataUrl?[imageDataUrl]:[]):imageDataUrl??[];
 const selected=(images.length ? options?.visionModel : undefined)??structuredModel(model,effort,images.length>0);
 const {$schema,...outputSchema}=z.toJSONSchema(schema);
 const content:Array<{type:"text";text:string}|{type:"image_url";image_url:{url:string}}>=[{type:"text",text}];
 for(const image of images)content.push({type:"image_url",image_url:{url:image}});
 const signal=AbortSignal.timeout(115000);
 const started=Date.now();
 const reasoning=options?.reasoningEffort?{effort:options.reasoningEffort,exclude:true}:structuredReasoning(selected);
 const send=async(strict:boolean)=>{
  try{return await fetch("https://openrouter.ai/api/v1/chat/completions",{
   method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Spark"},
   body:JSON.stringify({model:selected,messages:[{role:"system",content:strict?instructions:instructions+"\nReturn only one JSON object matching this schema: "+JSON.stringify(outputSchema)},{role:"user",content}],
    max_tokens:Math.min(32000,Math.max(1000,options?.maxTokens??(effort==="medium"?16000:12000))),
    ...(reasoning?{reasoning}:{}),
    provider:{require_parameters:true,...(options?.label==="lore review"?{sort:"throughput"}:{})},
    response_format:strict?{type:"json_schema",json_schema:{name:"calibre_spark_result",strict:true,schema:outputSchema}}:{type:"json_object"}
   }),signal});
  }catch{throw new GatewayError(504,"OpenRouter did not respond in time. Try again.");}
 };
 let response=await send(true);
 // As in Species Creator: only retry confirmed pre-inference schema/routing rejections.
 if([400,404,422].includes(response.status)){
  const detail=await response.json().catch(()=>null);
  const message=typeof detail?.error?.message==="string"?detail.error.message:"";
  if(/no endpoints found.*(?:support.*parameters|matching)|(?:json_schema|structured outputs?).*(?:not supported|unsupported)|(?:unsupported|not supported).*(?:json_schema|structured outputs?)/i.test(message))response=await send(false);
 }
 if(!response.ok){
  if(!response.bodyUsed)await response.body?.cancel().catch(()=>{});
  console.warn("Spark OpenRouter status",{model:selected,task:options?.label??"structured",status:response.status});
  throw statusError(response.status);
 }
 const data=await response.json().catch(()=>null),choice=data?.choices?.[0];
 console.info("Spark structured response",{model:selected,task:options?.label??"structured",elapsedMs:Date.now()-started,finish:choice?.finish_reason,completionTokens:data?.usage?.completion_tokens,reasoningTokens:data?.usage?.completion_tokens_details?.reasoning_tokens});
 if(choice?.message?.refusal||choice?.finish_reason==="content_filter")throw new GatewayError(422,"The selected provider declined the request.");
 if(choice?.finish_reason==="length"){
 console.warn("Spark output limit",{model:selected,task:options?.label??"structured",completionTokens:data?.usage?.completion_tokens,reasoningTokens:data?.usage?.completion_tokens_details?.reasoning_tokens});
 throw new GatewayError(422,options?.label?.startsWith("atlas world plan")?"The geography model reached its output limit before completing the world plan.":options?.label==="atlas continent identity review"?"The continent matcher reached its output limit. Saved identities and coastline are unchanged; retry missing matches or assign a known continent manually.":options?.label==="atlas named region batch"?"The region planner reached its output limit. Saved proposals are unchanged; try the four-region batch option.":options?.label==="lore review"?"The selected model reached its output limit. Choose Facts & connections or a different model and run another review. Your original lore is unchanged.":"The model ran out of space before completing the review. Try a smaller entry or another Spark mode.","output-limit");
 }
 const value=choice?.message?.content;
 if(typeof value!=="string"||!value.trim())throw new GatewayError(502,"OpenRouter returned no usable answer.");
 let json:unknown;
 try{const fence=value.trim().match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i);json=JSON.parse(fence?.[1]??value);}catch{throw new GatewayError(502,"The AI returned an unreadable answer. Try again.");}
 const parsed=schema.safeParse(json);
 if(!parsed.success)throw new GatewayError(502,"The AI returned an invalid answer. Try again.");
 return parsed.data;
}
