import {recordedStageAtYear} from "./character-evolution";
import {attitudeContext} from "./character-attitudes";
import {personalConversationContext,type ConversationSubject,type ConversationEvent} from "./character-personality";
import {automaticContextAllowed,budgetContext} from "./world-context";
type Subject=ConversationSubject&{is_secret:boolean};
export function writingCharacterContext(entries:readonly Subject[],events:readonly ConversationEvent[],options:{projectId:string;year?:number;castIds:readonly string[];povId?:string|null;excludedIds?:readonly string[];maxBytes?:number}){
 const excluded=new Set(options.excludedIds??[]);
 const ids=[...new Set([options.povId,...options.castIds].filter((id):id is string=>!!id))].filter(id=>!excluded.has(id));
 const safeEvents=events.filter(e=>!excluded.has(e.id));
 const limit=options.maxBytes??3000;
 const results=[];
 for(const id of ids.slice(0,8)){
  const subject=entries.find(e=>e.id===id);
  if(!subject||!automaticContextAllowed(subject,options.projectId,options.year)||!["character","ruler"].includes(subject.type))continue;
  if(options.year!==undefined&&subject.end_year!=null&&subject.end_year<options.year)continue;
  const context=personalConversationContext(subject,safeEvents,options.projectId,options.year);
  const personality=budgetContext(context.personality.map(p=>({label:p.label,value:p.value.slice(0,200)})),350);
  const memories=budgetContext(context.personalMemories.map(m=>({title:m.title,year:m.year,account:m.account.slice(0,200),emotion:m.emotion.slice(0,80),effect:m.effect.slice(0,100)})),550);
  const knowledge=budgetContext(context.personalKnowledge.map(k=>({statement:k.statement.slice(0,200),state:k.state,learnedYear:k.learnedYear})),550);
  const attitudes=attitudeContext(subject.properties,entries,{projectId:options.projectId,subjectId:id,year:options.year,excludedIds:options.excludedIds,allowedIds:ids,maxBytes:650});
  const stage=recordedStageAtYear(subject.properties,options.year);
  const recordedAppearance=stage?{name:stage.name,recordedYear:stage.year,recordedAge:stage.age,changes:stage.changes,notes:stage.notes.slice(0,200)}:undefined;
  if(personality.length||memories.length||knowledge.length||attitudes.length||recordedAppearance)results.push({id,name:subject.name,role:id===options.povId?"viewpoint":"cast",personality,personalMemories:memories,personalKnowledge:knowledge,personalAttitudes:attitudes,recordedAppearance});
 }
 return budgetContext(results,limit);
}
