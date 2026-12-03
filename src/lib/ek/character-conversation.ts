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
