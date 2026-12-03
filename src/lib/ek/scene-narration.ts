import {narrationSegments,MAX_NARRATION_CHARS} from "./narration";
import {directedVoice,type Delivery} from "./audio-director";
import type {VoiceProfile} from "./character-voice";
export type ScriptSpeaker={id:string;name:string;voice:VoiceProfile};
export type ScriptLine={id:number;kind:"narration"|"dialogue";text:string;speaker:string;reason:string;delivery?:Delivery};
export const UNASSIGNED="unassigned";
const speechVerbs="said|asked|replied|whispered|shouted|murmured|answered|called|cried|muttered|growled|yelled|added|exclaimed";
function escaped(value:string){return value.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,"\\$&");}
function speakerHint(before:string,after:string,speakers:readonly ScriptSpeaker[]){
 const matches=new Set<string>();
 for(const person of speakers){
  const name=escaped(person.name.trim());
  if(!name)continue;
  const a=new RegExp("(?:^|[\\s,.;:!?])"+name+"\\s+(?:"+speechVerbs+")\\s*[,.:!?]?\\s*$","iu");
  const b=new RegExp("^\\s*[,.;:!?]?\\s*(?:"+name+"\\s+(?:"+speechVerbs+")|(?:"+speechVerbs+")\\s+"+name+")(?=$|[\\s,.;:!?])","iu");
  if(a.test(before)||b.test(after))matches.add(person.id);
 }
 return matches.size===1?[...matches][0]!:UNASSIGNED;
}
/** Conservative quoted dialogue detection. Keep every source character, including
 * punctuation and attribution, in the original sequence. Never infer from proximity alone. */
export function buildSceneScript(text:string,speakers:readonly ScriptSpeaker[]):ScriptLine[]{
 if(!text.trim()||text.length>MAX_NARRATION_CHARS)throw new Error("Choose a passage of up to 2,000 characters.");
 const out:ScriptLine[]=[];
 const pattern=/“[^”\n]+”|"[^"\n]+"/gu;
 let cursor=0;
 function add(kind:ScriptLine["kind"],value:string,speaker:string,reason:string){
  if(!value)return;
  out.push({id:out.length,kind,text:value,speaker,reason});
 }
 for(const match of text.matchAll(pattern)){
  const start=match.index!,end=start+match[0].length;
  add("narration",text.slice(cursor,start),"narrator","Unquoted prose");
  const speaker=speakerHint(text.slice(Math.max(cursor,start-180),start),text.slice(end,end+180),speakers);
  add("dialogue",match[0],speaker,speaker===UNASSIGNED?"Choose the speaker":"Suggested from explicit dialogue attribution");
  cursor=end;
 }
 add("narration",text.slice(cursor),"narrator","Unquoted prose");
 return out;
}
export function sceneAudioPlan(lines:readonly ScriptLine[],narrator:VoiceProfile,speakers:readonly ScriptSpeaker[]){
 return lines.flatMap(line=>{
  if(!line.text.trim())return [];
  const profile=line.speaker==="narrator"?narrator:speakers.find(s=>s.id===line.speaker)?.voice;
  if(!profile)throw new Error("Assign a voice to every spoken line first.");
  const delivery=line.delivery??"saved",resolved=directedVoice(profile,delivery);
  return narrationSegments(line.text,resolved).map((text,index)=>({id:line.id+":"+index,speaker:line.speaker,text,profile:resolved,baseProfile:profile,delivery}));
 });
}

export const MAX_SCENE_BATCH=12;
export function missingSceneParts<T extends {id:string}>(plan:readonly T[],clips:Readonly<Record<string,string>>):T[]{
 return plan.filter(p=>!clips[p.id]).slice(0,MAX_SCENE_BATCH);
}
export function completeScenePlaylist<T extends {id:string}>(plan:readonly T[],clips:Readonly<Record<string,string>>){
 return plan.length&&plan.every(p=>!!clips[p.id])?plan.map(p=>({id:p.id,url:clips[p.id]!})):[];
}
