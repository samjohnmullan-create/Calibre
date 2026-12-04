import {readVoiceProfile,splitSpeech,type VoiceProfile} from "./character-voice";
import {automaticContextAllowed} from "./world-context";
import type {GroupTurn} from "./group-conversation";
type Member={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null;end_year?:number|null};
export type GroupAudioPart={id:string;entryId:string;name:string;text:string;profile:VoiceProfile};
export function groupAudioPlan(history:readonly GroupTurn[],entries:readonly Member[],projectId:string,year?:number){
 const parts:GroupAudioPart[]=[],unavailable:string[]=[];
 for(const [i,turn] of history.entries()){
  if(!turn.speakerId)continue; // Author direction is not spoken dialogue.
  const entry=entries.find(e=>e.id===turn.speakerId&&["character","ruler"].includes(e.type)&&automaticContextAllowed(e,projectId,year)&&(year===undefined||e.end_year==null||e.end_year>=year));
  const profile=entry&&readVoiceProfile(entry.properties);
  if(!entry||!profile){unavailable.push("Turn "+(i+1)+": "+(entry?.name??"Unavailable character")+" needs a saved voice.");continue;}
  try{for(const [j,text] of splitSpeech(turn.text,profile).entries())parts.push({id:i+":"+j,entryId:entry.id,name:entry.name,text,profile});}catch{unavailable.push("Turn "+(i+1)+": "+entry.name+" could not be segmented.");}
 }
 if(parts.length>120)throw new Error("Select a shorter conversation (up to 120 speech clips).");
 return {parts,unavailable};
}
