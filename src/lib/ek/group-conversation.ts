import {z} from "zod";
import {chatModelSchema} from "./character-conversation";
import {automaticContextAllowed} from "./world-context";
const id=z.string().uuid(),year=z.number().int().min(-1000000000).max(1000000000);
const roster=z.array(id).min(2).max(4).refine(ids=>new Set(ids).size===ids.length,"Choose distinct characters");
export const groupTurnSchema=z.object({speakerId:id.nullable(),text:z.string().trim().min(1).max(2000)}).strict();
export type GroupTurn=z.infer<typeof groupTurnSchema>;
const memberTurns=(members:string[],history:GroupTurn[])=>history.every(t=>t.speakerId===null||members.includes(t.speakerId));
export const groupConversationInput=z.object({projectId:id,members:roster,speakerId:id,year:year.optional(),yearRealmId:id.optional(),model:chatModelSchema.optional(),situation:z.string().trim().max(1000).default(""),message:z.string().trim().max(2000).default(""),history:z.array(groupTurnSchema).max(12).default([])}).strict().refine(v=>v.members.includes(v.speakerId)&&memberTurns(v.members,v.history),"Invalid speaker or history").refine(v=>!!v.message||v.history.length>0||!!v.situation,"Provide a situation or message");
export const groupArchive=z.object({version:z.literal(1),projectId:id,members:roster,year:year.optional(),yearRealmId:id.optional(),model:chatModelSchema.optional(),situation:z.string().max(1000),history:z.array(groupTurnSchema).max(60)}).strict().refine(v=>memberTurns(v.members,v.history),"Invalid transcript");
export function readGroupArchive(text:string,projectId:string){if(new TextEncoder().encode(text).length>400000)throw new Error("Transcript too large");const a=groupArchive.parse(JSON.parse(text));if(a.projectId!==projectId)throw new Error("Transcript belongs to another world");return a;}
type Member={id:string;name:string;project_id:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null;end_year?:number|null};
export function groupRoster<T extends Member>(entries:readonly T[],members:readonly string[],projectId:string,year?:number):T[]{
 return members.map(id=>{const e=entries.find(x=>x.id===id);if(!e||!automaticContextAllowed(e,projectId,year)||!["character","ruler"].includes(e.type)||(year!==undefined&&e.end_year!=null&&year>e.end_year))throw new Error("A group member is unavailable at this time.");return e;});
}
export function spokenHistory(history:readonly GroupTurn[],members:readonly Pick<Member,"id"|"name">[]){return history.map(t=>({speaker:t.speakerId===null?"Author":members.find(m=>m.id===t.speakerId)?.name??"Unavailable speaker",text:t.text}));}
