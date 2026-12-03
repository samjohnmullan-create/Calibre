import {z} from "zod";
import {loreFact,setLoreFact} from "./visual-lore";
import {instrumentSoundDescription} from "./instrument-forge";
import type {Property,LoreEntry} from "./api";
export const CULTURAL_MUSIC_KEY="_musical_design";
const text=z.string().max(1000);
export const culturalMusicSchema=z.object({kind:z.enum(["ensemble","tradition"]),cultureId:z.string().uuid().optional(),instruments:z.array(z.object({id:z.string().uuid(),role:z.string().max(160)}).strict()).max(12),form:text,tonal:text,rhythm:text,customs:text,teaching:text,occasion:text,purpose:text,repertoire:text,balance:text}).strict().refine(v=>new Set(v.instruments.map(i=>i.id)).size===v.instruments.length,"Duplicate instrument.");
export type CulturalMusic=z.infer<typeof culturalMusicSchema>;
export const blankCulturalMusic=(kind:CulturalMusic["kind"]):CulturalMusic=>({kind,instruments:[],form:"",tonal:"",rhythm:"",customs:"",teaching:"",occasion:"",purpose:"",repertoire:"",balance:""});
export function readCulturalMusic(p:unknown):CulturalMusic|null{try{return culturalMusicSchema.parse(JSON.parse(loreFact(p,CULTURAL_MUSIC_KEY)||"null"));}catch{return null;}}
export function writeCulturalMusic(p:Property[],v:CulturalMusic){return setLoreFact(p,CULTURAL_MUSIC_KEY,JSON.stringify(culturalMusicSchema.parse(v)));}
export function culturalMusicContext(v:CulturalMusic,entries:readonly LoreEntry[],projectId:string){
 const visible=entries.filter(e=>e.project_id===projectId&&!e.is_secret);
 const culture=visible.find(e=>e.id===v.cultureId&&["civilisation","kingdom","region","settlement","faction","religion"].includes(e.type));
 const instruments=v.instruments.flatMap(i=>{const e=visible.find(x=>x.id===i.id&&x.type==="instrument");return e?[{name:e.name,role:i.role,sound:instrumentSoundDescription(e.properties).slice(0,220)}]:[];});
 return {culture:culture?{name:culture.name,summary:(culture.summary??"").slice(0,300)}:null,instruments,form:v.form,tonal:v.tonal,rhythm:v.rhythm,customs:v.customs,teaching:v.teaching,occasion:v.occasion,purpose:v.purpose,repertoire:v.repertoire,balance:v.balance};
}
export function culturalMusicPrompt(v:CulturalMusic,entries:readonly LoreEntry[],projectId:string,name:string){
 const context=culturalMusicContext(v,entries,projectId);
 return ["Compose original music for "+name+".",context.culture?"Culture: "+context.culture.name:"",context.form,context.tonal,context.rhythm,context.occasion,context.purpose,context.balance,...context.instruments.map(i=>i.name+": "+i.role+"; "+i.sound),"Respect the specified instrumentation; no imitation of existing performers."].filter(Boolean).join(". ").slice(0,1600);
}
