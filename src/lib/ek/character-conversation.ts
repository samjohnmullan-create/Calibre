import {z} from "zod";
export const CONVERSATION_MODES=["conversation","interview","roleplay"] as const;
export const conversationTurnSchema=z.object({role:z.enum(["user","assistant"]),text:z.string().trim().min(1).max(2000)}).strict();
export type ConversationTurn=z.infer<typeof conversationTurnSchema>;
export const conversationInput=z.object({
 projectId:z.string().uuid(),entryId:z.string().uuid(),
 mode:z.enum(CONVERSATION_MODES),year:z.number().int().min(-1000000000).max(1000000000).optional(),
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
 mode:z.enum(CONVERSATION_MODES),year:z.number().int().min(-1000000000).max(1000000000).optional(),
 history:z.array(conversationTurnSchema).min(2).max(40)
}).strict().refine(v=>v.history.length%2===0&&v.history.every((t,i)=>t.role===(i%2===0?"user":"assistant")),"Invalid transcript");
export function loadConversationArchive(text:string,projectId:string,entryId:string){
 if(new TextEncoder().encode(text).length>600000)throw new Error("Conversation file is too large.");
 const result=conversationArchive.parse(JSON.parse(text));
 if(result.projectId!==projectId||result.entryId!==entryId)throw new Error("This conversation belongs to another character or world.");
 return result;
}
