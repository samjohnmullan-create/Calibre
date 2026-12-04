import {automaticContextAllowed,contextEdgeActive,rankContextNeighbors,type ContextEntry,type ContextEdge} from "./world-context";
import {loreFact} from "./visual-lore";
import {soundPrompt,type SoundBrief} from "./sound-forge";
type Subject=ContextEntry&{type:string;properties:unknown};
const audible=["world","continent","kingdom","region","settlement","landmark","road","territory","biome","fauna","species","flora","instrument","artefact"];
const keys=["Climate","Habitat","Topography","Climate & weather hazards","Sounds","Vocalisation","Movement","Habits","Timbre & dynamics","Materials","Setting"];
export function soundscapeCandidates<T extends Subject>(subject:T,entries:readonly T[],edges:readonly ContextEdge[],projectId:string,year?:number){
 if(subject.project_id!==projectId||!automaticContextAllowed(subject,projectId,year))return [];
 const ids=new Set(edges.filter(e=>contextEdgeActive(e,projectId,year)).flatMap(e=>e.source_id===subject.id?[e.target_id]:e.target_id===subject.id?[e.source_id]:[]));
 const selected=entries.filter(e=>e.id!==subject.id&&automaticContextAllowed(e,projectId,year)&&audible.includes(e.type)&&(ids.has(e.id)||subject.mentions?.includes(e.id)||e.mentions?.includes(subject.id)));
 return rankContextNeighbors(selected,subject.name+" "+(subject.summary??"")).slice(0,30);
}
export function reviewedSoundscape(brief:SoundBrief,subject:{name:string;summary?:string|null;properties?:unknown},candidates:readonly Subject[],selectedIds:readonly string[]){
 const selected=[...new Set(selectedIds)].slice(0,4).flatMap(id=>{const e=candidates.find(e=>e.id===id);return e?[e]:[];});
 const base=soundPrompt({...brief,prompt:""},subject);
 const parts=[base],included:string[]=[];
 // Keep whole short facts rather than truncating an unseen source in the final prompt.
 for(const e of selected){
  const fact=keys.map(k=>loreFact(e.properties,k).trim()).find(Boolean)||e.summary?.trim()||"";
  const text="Context: "+e.name.slice(0,55)+(fact?" — "+fact.slice(0,85):"")+".";
  if(parts.join(" ").length+1+text.length<=450){parts.push(text);included.push(e.id);}
 }
 return {prompt:parts.join(" "),included};
}
