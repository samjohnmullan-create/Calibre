import {PERSONALITY_FIELDS,personalityHistory,writePersonalityHistory,personalitySnapshotSchema} from "./character-personality";
import {z} from "zod";
import type {Property} from "./api";
import {MEMORY_KINDS,readMemories,writeMemories,memorySchema} from "./character-memories";
import {KNOWLEDGE_STATES,readKnowledge,writeKnowledge,knowledgeSchema} from "./character-knowledge";
import {readAttitudes,writeAttitudes,attitudeSchema} from "./character-attitudes";
const score=z.number().int().min(0).max(100);
export const impactSchema=z.object({
 memories:z.array(z.object({title:z.string().trim().min(1).max(100),kind:z.enum(MEMORY_KINDS),account:z.string().trim().min(1).max(1600),emotion:z.string().max(300),effect:z.string().max(500)}).strict()).max(3),
 knowledge:z.array(z.object({statement:z.string().trim().min(1).max(1000),state:z.enum(KNOWLEDGE_STATES),source:z.string().max(400)}).strict()).max(3),
 personality:z.array(z.object({field:z.enum(PERSONALITY_FIELDS.map(f=>f.key) as [string,...string[]]),value:z.string().trim().min(1).max(1200)}).strict()).max(2).optional(),
 attitudes:z.array(z.object({trust:score,affection:score,respect:score,fear:score,resentment:score,loyalty:score,reason:z.string().trim().min(1).max(500)}).strict()).max(1),
}).strict();
export type EventImpact=z.infer<typeof impactSchema>;
export type ImpactReview={suggestions:EventImpact;eventId:string;eventName:string;eventUpdatedAt:string;year:number;subjectUpdatedAt:string;targetId?:string;targetName?:string;targetUpdatedAt?:string};
export function impactChoices(impact:EventImpact){return [...impact.memories.map((m,i)=>({key:"m"+i,label:"Memory · "+m.title,text:[m.account,m.emotion,m.effect].filter(Boolean).join("\n")})),...impact.knowledge.map((k,i)=>({key:"k"+i,label:"Knowledge · "+k.state,text:k.statement+(k.source?"\nSource: "+k.source:"")})),...(impact.personality??[]).map((p,i)=>({key:"p"+i,label:"Personality · "+(PERSONALITY_FIELDS.find(f=>f.key===p.field)?.label??p.field),text:p.value})),...impact.attitudes.map((a,i)=>({key:"a"+i,label:"Relationship attitude",text:"Trust "+a.trust+" · Affection "+a.affection+" · Respect "+a.respect+" · Fear "+a.fear+" · Resentment "+a.resentment+" · Loyalty "+a.loyalty+"\n"+a.reason}))];}
export function applyEventImpact(properties:Property[],review:ImpactReview,selected:readonly string[],makeId:()=>string):Property[]{
 const s=impactSchema.parse(review.suggestions),keys=new Set(selected),valid=new Set(impactChoices(s).map(c=>c.key));
 if(!keys.size||[...keys].some(k=>!valid.has(k)))throw new Error("Choose valid suggestions to apply.");
 const memories=readMemories(properties),knowledge=readKnowledge(properties),attitudes=readAttitudes(properties),personality=personalityHistory(properties);
 const norm=(x:string)=>x.trim().toLowerCase();
 for(const [i,m] of s.memories.entries())if(keys.has("m"+i)){
  if(memories.some(x=>x.eventId===review.eventId&&norm(x.title)===norm(m.title)))throw new Error("A matching event memory already exists.");
  memories.push(memorySchema.parse({...m,id:makeId(),eventId:review.eventId,year:review.year,private:false}));
 }
 for(const [i,k] of s.knowledge.entries())if(keys.has("k"+i)){
  if(knowledge.some(x=>norm(x.statement)===norm(k.statement)&&x.learnedYear===review.year&&x.state===k.state))throw new Error("A matching knowledge record already exists.");
  knowledge.push(knowledgeSchema.parse({...k,id:makeId(),learnedYear:review.year}));
 }
 for(const [i,a] of s.attitudes.entries())if(keys.has("a"+i)){
  if(!review.targetId)throw new Error("Choose a relationship target.");
  if(attitudes.some(x=>x.targetId===review.targetId&&x.year===review.year))throw new Error("An attitude already exists for this character and year. Edit it in Connections instead.");
  attitudes.push(attitudeSchema.parse({...a,id:makeId(),targetId:review.targetId,year:review.year,excludeFromSpark:false}));
 }
 for(const [i,p] of (s.personality??[]).entries())if(keys.has("p"+i)){if(personality.some(x=>x.field===p.field&&x.year===review.year))throw new Error("A personality snapshot already exists for this trait and year. Edit it in Personality instead.");personality.push(personalitySnapshotSchema.parse({...p,id:makeId(),year:review.year}));}
 let next=properties;
 if(s.memories.some((_,i)=>keys.has("m"+i)))next=writeMemories(next,memories);
 if(s.knowledge.some((_,i)=>keys.has("k"+i)))next=writeKnowledge(next,knowledge);
 if(s.attitudes.some((_,i)=>keys.has("a"+i)))next=writeAttitudes(next,attitudes);
 if((s.personality??[]).some((_,i)=>keys.has("p"+i)))next=writePersonalityHistory(next,personality);
 return next;
}
