import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {isCanonical} from "./canon-status";
export const SPECIMEN_KEY="_specimen_catalogue";
export const specimenSchema=z.object({id:z.string().uuid(),label:z.string().trim().min(1).max(100),year:z.number().int().min(-1000000000).max(1000000000).optional(),locationId:z.string().uuid().optional(),condition:z.enum(["Observed alive","Preserved specimen","Skeletal remains","Fossil","Illustrated reconstruction","Unknown"]),observations:z.string().trim().max(2000),uncertainties:z.string().trim().max(1000)}).strict();
export type Specimen=z.infer<typeof specimenSchema>;
type Entry={id:string;project_id:string;type:string;is_secret:boolean;properties:unknown;name:string};
export function specimenLocations<T extends Entry>(entries:readonly T[],projectId:string){return entries.filter(e=>e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties)&&["biome","region","territory","landmark","settlement"].includes(e.type));}
export function readSpecimens(properties:unknown):Specimen[]{try{const raw=JSON.parse(loreFact(properties,SPECIMEN_KEY)||"[]");if(!Array.isArray(raw))return [];const seen=new Set<string>();return raw.flatMap(v=>{const p=specimenSchema.safeParse(v);if(!p.success||seen.has(p.data.id))return [];seen.add(p.data.id);return [p.data];}).slice(0,60);}catch{return [];}}
export function writeSpecimens(properties:Property[],records:readonly Specimen[],allowedLocationIds:readonly string[]):Property[]{if(records.length>60||new Set(records.map(r=>r.id)).size!==records.length)throw new Error("Use up to 60 unique specimen records.");const parsed=records.map(r=>specimenSchema.parse(r));if(parsed.some(r=>r.locationId&&!allowedLocationIds.includes(r.locationId)))throw new Error("A specimen location is unavailable. Review the linked location.");return setLoreFact(properties,SPECIMEN_KEY,parsed.length?JSON.stringify(parsed):"");}
export function specimensAtYear(properties:unknown,year?:number){return readSpecimens(properties).filter(r=>year===undefined||(r.year!==undefined&&r.year<=year)).sort((a,b)=>(a.year??Infinity)-(b.year??Infinity)||a.label.localeCompare(b.label));}
