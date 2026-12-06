import {recordedStageAtYear} from "./character-evolution";
import {recordYearForHistory,periodAvailable,historicalRecords,type ChronologyReference} from "./chronology-context";
import {memoryEventsInCharacterCalendar} from "./scene-chronology";
import {livingChronologyContext} from "./living-chronology";
import {attitudeContext} from "./character-attitudes";
import {personalConversationContext,type ConversationSubject,type ConversationEvent} from "./character-personality";
import {automaticContextAllowed,budgetContext} from "./world-context";
type Subject=ConversationSubject&{is_secret:boolean;realm_id?:string|null};
type Event=ConversationEvent&{realm_id?:string|null};
export function writingCharacterContext(entries:readonly Subject[],events:readonly Event[],options:{projectId:string;year?:number;clock?:ChronologyReference;castIds:readonly string[];povId?:string|null;excludedIds?:readonly string[];maxBytes?:number}){
 const excluded=new Set(options.excludedIds??[]);
 const ids=[...new Set([options.povId,...options.castIds].filter((id):id is string=>!!id))].filter(id=>!excluded.has(id));
 const safeEvents=events.filter(e=>!excluded.has(e.id));
 const limit=options.maxBytes??3000;
 const results=[];
 for(const id of ids.slice(0,8)){
  const subject=entries.find(e=>e.id===id);
  if(!subject||!["character","ruler"].includes(subject.type))continue;
  const local=options.clock?recordYearForHistory(options.clock,subject.realm_id):options.year;
  if(local===null||!automaticContextAllowed(subject,options.projectId,local)||options.clock&&!periodAvailable(subject,options.clock)||local!==undefined&&subject.end_year!=null&&subject.end_year<local)continue;
  const clock=options.clock;
  const events=clock&&local!==undefined?memoryEventsInCharacterCalendar(safeEvents,subject.realm_id,clock.realmIds,clock.anchors):safeEvents;
  const context=personalConversationContext(subject,events,options.projectId,local);
  const targets=clock?historicalRecords(entries,{...clock,realmId:subject.realm_id??null,year:local}):entries;
  const living=clock?.realmId&&clock.year!=null?livingChronologyContext(subject.properties,clock.realmId,clock.year,clock.realmIds,clock.anchors):undefined;
  const personality=budgetContext(context.personality.map(p=>({label:p.label,value:p.value.slice(0,200)})),350);
  const memories=budgetContext(context.personalMemories.map(m=>({title:m.title,year:m.year,account:m.account.slice(0,200),emotion:m.emotion.slice(0,80),effect:m.effect.slice(0,100)})),550);
  const knowledge=budgetContext(context.personalKnowledge.map(k=>({statement:k.statement.slice(0,200),state:k.state,learnedYear:k.learnedYear})),550);
  const attitudes=attitudeContext(subject.properties,targets,{projectId:options.projectId,subjectId:id,year:local,excludedIds:options.excludedIds,allowedIds:ids,maxBytes:650});
  const stage=recordedStageAtYear(subject.properties,local);
  const recordedAppearance=stage?{name:stage.name,recordedYear:stage.year,recordedAge:stage.age,changes:stage.changes,notes:stage.notes.slice(0,200)}:undefined;
  if(personality.length||memories.length||knowledge.length||attitudes.length||recordedAppearance||living)results.push({id,name:subject.name,recordYear:local??null,recordRealmId:subject.realm_id??null,livingChronology:living,role:id===options.povId?"viewpoint":"cast",personality,personalMemories:memories,personalKnowledge:knowledge,personalAttitudes:attitudes,recordedAppearance});
 }
 return budgetContext(results,limit);
}
