import {z} from "zod";
export const CHAT_MODELS=[
 {id:"auto",label:"Spark automatic"},
 {id:"deepseek/deepseek-v4.1-flash",label:"DeepSeek V4.1 Flash"},
 {id:"minimax/minimax-m3.1-flash",label:"MiniMax M3.1 Flash"},
 {id:"z-ai/glm-5.3-flash",label:"GLM 5.3 Flash"},
 {id:"moonshotai/kimi-k3.1-pro",label:"Kimi K3.1 Pro"},
 {id:"xiaomi/mimo-v2.6-pro",label:"Xiaomi MiMo V2.6 Pro"},
 {id:"xiaomi/mimo-v2.6-flash",label:"Xiaomi MiMo V2.6 Flash"},
 {id:"google/gemma-4-31b",label:"Gemma 4 31B"},
 {id:"google/gemini-3.8-flash",label:"Gemini 3.8 Flash"},
 {id:"openai/gpt-6-astra",label:"GPT-6 Astra"},
 {id:"openai/gpt-6-luna",label:"GPT-6 Luna"},
 {id:"qwen/qwen3.8-27b",label:"Qwen 3.8 27B"},
 {id:"anthropic/claude-sonnet-5.5",label:"Claude Sonnet 5.5"},
] as const;
export const chatModelSchema=z.enum(CHAT_MODELS.map(m=>m.id) as unknown as [typeof CHAT_MODELS[number]["id"],...typeof CHAT_MODELS[number]["id"][]]);
export type ChatModel=z.infer<typeof chatModelSchema>;
export function resolveChatModel(choice:ChatModel|undefined,mode:"lite"|"thinking"){
 return !choice||choice==="auto"?(mode==="lite"?"deepseek/deepseek-v4.1-flash":"minimax/minimax-m3.1-flash"):chatModelSchema.parse(choice);
}
export const CONVERSATION_MODES=["conversation","interview","roleplay"] as const;
export const conversationTurnSchema=z.object({role:z.enum(["user","assistant"]),text:z.string().trim().min(1).max(2000),model:z.string().max(160).optional(),elapsedMs:z.number().int().nonnegative().optional()}).strict();
export type ConversationTurn=z.infer<typeof conversationTurnSchema>;
export const conversationInput=z.object({
 projectId:z.string().uuid(),entryId:z.string().uuid(),
 model:chatModelSchema.optional(),mode:z.enum(CONVERSATION_MODES),year:z.number().int().min(-1000000000).max(1000000000).optional(),yearRealmId:z.string().uuid().optional(),
 message:z.string().trim().min(1).max(2000),history:z.array(conversationTurnSchema).max(10).default([]),
}).strict().refine(v=>v.history.every((t,i)=>t.role===(i%2===0?"user":"assistant"))&&v.history.length%2===0,"History must contain complete alternating turns");
export type ConversationInput=z.infer<typeof conversationInput>;

export const INTERVIEW_PROMPTS:Record<ConversationInput["mode"],readonly string[]>={
 conversation:["What do you want most?","What makes you laugh?","Who do you trust?"],
 interview:["What is your greatest regret?","What belief would you never abandon?","What experience changed you?"],
 roleplay:["A stranger offers you an unexpected alliance. How do you respond?","Someone challenges your beliefs in public. What do you say?","You must choose between loyalty and ambition. What matters most?"]
};
export const conversationArchive=z.object({
 version:z.literal(1),projectId:z.string().uuid(),entryId:z.string().uuid(),
 model:chatModelSchema.optional(),mode:z.enum(CONVERSATION_MODES),year:z.number().int().min(-1000000000).max(1000000000).optional(),yearRealmId:z.string().uuid().optional(),
 history:z.array(conversationTurnSchema).min(2).max(40)
}).strict().refine(v=>v.history.length%2===0&&v.history.every((t,i)=>t.role===(i%2===0?"user":"assistant")),"Invalid transcript");
export function loadConversationArchive(text:string,projectId:string,entryId:string){
 if(new TextEncoder().encode(text).length>600000)throw new Error("Conversation file is too large.");
 const result=conversationArchive.parse(JSON.parse(text));
 if(result.projectId!==projectId||result.entryId!==entryId)throw new Error("This conversation belongs to another character or world.");
 return result;
}
