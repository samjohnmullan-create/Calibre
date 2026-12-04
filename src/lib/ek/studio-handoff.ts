import {supportsMusicForge} from "./music-forge";
import {readScene} from "./scene-studio";
export function handoffId(value:unknown):string|undefined {
  return typeof value==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : undefined;
}
export function audioToolFor(type:string):"voices"|"instruments"|"music"|undefined {
  if(type==="character"||type==="ruler")return "voices";
  if(type==="instrument")return "instruments";
  if(supportsMusicForge(type))return "music";
}
type Subject={id:string;project_id:string;type:string};
export function handoffSubject<T extends Subject>(entries:readonly T[],projectId:string,id?:string):T|undefined {
  return id?entries.find(e=>e.id===id&&e.project_id===projectId):undefined;
}
export function sceneUsesSubject(scene:{properties:unknown;mentions?:readonly string[]|null},id:string):boolean {
  const plan=readScene(scene.properties);
  return plan.locationId===id||plan.cast.some(c=>c.entryId===id)||plan.props.some(p=>p.entryId===id)||!!scene.mentions?.includes(id);
}
