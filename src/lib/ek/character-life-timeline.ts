import {lifeStages,recordedStageAtYear} from "./character-evolution";
import {readMemories,memoryAvailability,type MemoryEvent} from "./character-memories";
import {readKnowledge,knowledgeAtYear} from "./character-knowledge";
import {readAttitudes,attitudesAtYear,attitudeContext} from "./character-attitudes";
import {isCanonical} from "./canon-status";
import {personalityAtYear,personalityHistory,PERSONALITY_FIELDS} from "./character-personality";
export type TimelineKind="Life stage"|"Memory"|"Knowledge"|"Attitude"|"Active period"|"Personality";
export type LifeTimelineItem={id:string;kind:TimelineKind;title:string;year?:number;age?:number;detail?:string;section:string;eventId?:string;excluded?:boolean};
type Entry={id:string;project_id:string;type:string;name:string;properties:unknown;is_secret:boolean;start_year?:number|null;end_year?:number|null};
export function characterLifeTimeline(subject:Entry,entries:readonly Entry[],projectId:string):LifeTimelineItem[]{
 if(subject.project_id!==projectId||!["character","ruler"].includes(subject.type))return [];
 const local=entries.filter(e=>e.project_id===projectId&&!e.is_secret);
 const event=(id?:string)=>local.find(e=>e.id===id&&e.type==="event");
 const result:LifeTimelineItem[]=[
 ...lifeStages(subject.properties).map(s=>({id:"stage:"+s.id,kind:"Life stage" as const,title:s.name,year:s.year,age:s.age,detail:s.notes,section:"character-evolution",eventId:event(s.eventId)?.id})),
 ...readMemories(subject.properties).map(m=>({id:"memory:"+m.id,kind:"Memory" as const,title:m.title,year:m.year,age:m.age,detail:[m.account,m.emotion,m.effect].filter(Boolean).join("\n"),section:"character-memories",eventId:event(m.eventId)?.id,excluded:m.private})),
 ...personalityHistory(subject.properties).map(p=>({id:"personality:"+p.id,kind:"Personality" as const,title:PERSONALITY_FIELDS.find(f=>f.key===p.field)?.label??p.field,year:p.year,detail:p.value,section:"character-personality"})),
 ...readKnowledge(subject.properties).map(k=>({id:"knowledge:"+k.id,kind:"Knowledge" as const,title:k.state,year:k.learnedYear,detail:k.statement,section:"character-knowledge"})),
 ...readAttitudes(subject.properties).map(a=>({id:"attitude:"+a.id,kind:"Attitude" as const,title:"Towards "+(local.find(e=>e.id===a.targetId&&["character","ruler"].includes(e.type))?.name??"Unavailable character"),year:a.year,detail:"Trust "+a.trust+" · Affection "+a.affection+" · Respect "+a.respect+" · Fear "+a.fear+" · Resentment "+a.resentment+" · Loyalty "+a.loyalty+(a.reason?"\n"+a.reason:""),section:"connections",excluded:a.excludeFromSpark})),
 ];
 if(subject.start_year!=null)result.push({id:"start",kind:"Active period",title:"Recorded active period begins",year:subject.start_year,section:"active-period"});
 if(subject.end_year!=null)result.push({id:"end",kind:"Active period",title:"Recorded active period ends",year:subject.end_year,section:"active-period"});
 return result.sort((a,b)=>(a.year??Infinity)-(b.year??Infinity)||(a.age??Infinity)-(b.age??Infinity)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
}
export function lifePerspectiveAt(subject:Entry,entries:readonly Entry[],projectId:string,year?:number){
 if(subject.project_id!==projectId||!["character","ruler"].includes(subject.type)||!isCanonical(subject.properties)||(year!==undefined&&(!Number.isSafeInteger(year)||Math.abs(year)>1000000000||(subject.start_year!=null&&year<subject.start_year)||(subject.end_year!=null&&year>subject.end_year))))return null;
 const events:MemoryEvent[]=entries.filter(e=>e.project_id===projectId&&e.type==="event"&&!e.is_secret&&isCanonical(e.properties));
 const stage=recordedStageAtYear(subject.properties,year);
 return {stage,personality:personalityAtYear(subject.properties,year),memories:readMemories(subject.properties).filter(m=>memoryAvailability(m,{year},events,projectId).ok),knowledge:knowledgeAtYear(readKnowledge(subject.properties),year),attitudes:attitudeContext(subject.properties,entries,{projectId,subjectId:subject.id,year,maxBytes:10000})};
}
