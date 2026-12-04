import {supportsSoundForge} from "./sound-forge";
import {supportsMusicForge} from "./music-forge";
import {emptyScene,newSceneMember,readScene,readStoryboard,SCENE_LOCATIONS,SCENE_KEY,type ScenePlan} from "./scene-studio";
import {loreFact,setLoreFact} from "./visual-lore";
import {readableWriting,writingLinks} from "./writing-links";
import type {Property} from "./api";
export function handoffId(value:unknown):string|undefined {
  return typeof value==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : undefined;
}
export function audioToolFor(type:string):"voices"|"instruments"|"music"|undefined {
  if(type==="character"||type==="ruler")return "voices";
  if(type==="instrument")return "instruments";
  if(supportsMusicForge(type))return "music";
}
export type SubjectAudioTool="voices"|"instruments"|"music"|"sounds";
export function requestedAudioTool(type:string|undefined,requested:unknown):SubjectAudioTool|undefined{
 if(requested==="sounds"&&(!type||supportsSoundForge(type)))return "sounds";
 return type?audioToolFor(type):undefined;
}
type Subject={id:string;project_id:string;type:string};
export function handoffSubject<T extends Subject>(entries:readonly T[],projectId:string,id?:string):T|undefined {
  return id?entries.find(e=>e.id===id&&e.project_id===projectId):undefined;
}
export function sceneUsesSubject(scene:{properties:unknown;mentions?:readonly string[]|null},id:string):boolean {
  const plans=[readScene(scene.properties),...readStoryboard(scene.properties).map(s=>s.plan)];
  const seed=readSceneSeed(scene.properties);
  return plans.some(plan=>plan.locationId===id||plan.cast.some(c=>c.entryId===id)||plan.props.some(p=>p.entryId===id))||(!loreFact(scene.properties,SCENE_KEY)&&(seed.locationId===id||seed.castIds.includes(id)))||!!scene.mentions?.includes(id);
}

type SceneSubject=Subject&{is_secret:boolean;cover_path?:string|null;properties?:unknown};
type SceneSeed={castIds:string[];locationId?:string;direction?:string;year?:number;bookId?:string;chapterId?:string};
const SEED="_scene_handoff";
function validYear(value:unknown):number|undefined{return typeof value==="number"&&Number.isInteger(value)&&Math.abs(value)<=1000000000?value:undefined;}
export function readSceneSeed(properties:unknown):SceneSeed{
  try{const x=JSON.parse(loreFact(properties,SEED)||"null");if(!x||typeof x!=="object")return {castIds:[]};
  return {castIds:Array.isArray(x.castIds)?[...new Set<string>(x.castIds.map(handoffId).filter(Boolean))].slice(0,4):[],locationId:handoffId(x.locationId),direction:typeof x.direction==="string"?x.direction.slice(0,1800):undefined,year:validYear(x.year),bookId:handoffId(x.bookId),chapterId:handoffId(x.chapterId)};
  }catch{return {castIds:[]};}
}
export function seedSceneFromContext(entries:readonly SceneSubject[],projectId:string,input:{subjectId?:string;castIds?:readonly string[];locationId?:string|null;passage?:string;year?:number|null;bookId?:string;chapterId?:string}):Property[]{
  const permitted=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&handoffId(e.id));
  const isPerson=(e:SceneSubject)=>["character","ruler"].includes(e.type);
  const isPlace=(e:SceneSubject)=>(SCENE_LOCATIONS as readonly string[]).includes(e.type);
  const linked=writingLinks(input.passage??"").map(l=>l.id);
  const ids=[...new Set([...linked,input.subjectId,...(input.castIds??[])].filter((id):id is string=>!!id))];
  const castIds=ids.filter(id=>permitted.some(e=>e.id===id&&isPerson(e))).slice(0,4);
  const locationId=[...linked,input.locationId,input.subjectId].find(id=>permitted.some(e=>e.id===id&&isPlace(e)));
  const direction=readableWriting(input.passage??"").trim();
  if(direction.length>1800)throw new Error("Choose a shorter scene passage (up to 1,800 characters).");
  return setLoreFact([],SEED,JSON.stringify({castIds,locationId,direction:direction||undefined,year:validYear(input.year),bookId:handoffId(input.bookId),chapterId:handoffId(input.chapterId)}));
}
export function initialScenePlan(properties:unknown,entries:readonly SceneSubject[],projectId:string):ScenePlan{
  if(loreFact(properties,SCENE_KEY))return readScene(properties);
  const seed=readSceneSeed(properties), allowed=entries.filter(e=>e.project_id===projectId&&!e.is_secret);
  const cast=seed.castIds.flatMap(id=>{const e=allowed.find(e=>e.id===id&&["character","ruler"].includes(e.type));return e?[{...newSceneMember(id,0),useIdentity:!!(loreFact(e.properties,"_identity_face")||e.cover_path)}]:[];}).map((m,i)=>({...m,position:newSceneMember(m.entryId,i).position}));
  const location=allowed.find(e=>e.id===seed.locationId&&(SCENE_LOCATIONS as readonly string[]).includes(e.type));
  return {...emptyScene(),cast,locationId:location?.id,year:seed.year,direction:seed.direction??""};
}

/** Find previously created scenes for a chapter without copying or changing lore. */
export function scenesForChapter<T extends Subject & {properties:unknown}>(entries:readonly T[],projectId:string,bookId:string,chapterId:string):T[]{
 return entries.filter(e=>{
  if(e.project_id!==projectId||!["story","event"].includes(e.type))return false;
  const source=readSceneSeed(e.properties);
  return source.bookId===bookId&&source.chapterId===chapterId;
 });
}
export function audioSubjectCompatible(type:string,tool:string):boolean{
 return tool==="instruments"?type==="instrument":tool==="voices"?["character","ruler"].includes(type):tool==="music"?supportsMusicForge(type):tool==="sounds"?supportsSoundForge(type):false;
}
/** A reviewable acoustic brief, never an automatic provider submission. */
export function sceneAudioContext(properties:unknown,entries:readonly (SceneSubject & {name:string})[],projectId:string):string{
 const saved=!!loreFact(properties,SCENE_KEY),seed=readSceneSeed(properties);
 if(!saved&&!seed.locationId&&!seed.castIds.length&&!seed.direction)return "";
 const plan=saved?readScene(properties):initialScenePlan(properties,entries,projectId);
 const place=entries.find(e=>e.id===plan.locationId&&e.project_id===projectId&&!e.is_secret&&(SCENE_LOCATIONS as readonly string[]).includes(e.type));
 return [place?"Setting: "+place.name.slice(0,80):"",plan.atmosphere!=="Automatic"?"Atmosphere: "+plan.atmosphere:"",plan.weather!=="Automatic"?"Weather: "+plan.weather:"",plan.timeOfDay!=="Automatic"?"Time: "+plan.timeOfDay:"",plan.year!==undefined?"World year: "+plan.year:"",plan.direction.trim()?"Scene direction: "+plan.direction.trim().slice(0,260):""].filter(Boolean).join(". ");
}
