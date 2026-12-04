import {z} from "zod";
import {automaticContextAllowed,contextEdgeActive} from "./world-context";
import {eligibleMap,type SourceMap} from "./open-worlds";
import {attributeKey,ingredientSelectionProfile} from "./ingredient-profile";
import {ingredientCandidates,type IngredientSelection} from "./natural-forge";
import {loreFact,setLoreFact} from "./visual-lore";
import type {Property} from "./api";
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null;end_year?:number|null};
type Edge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
type Placement={id:string;project_id:string;map_id:string;lore_entry_id:string|null;layer_id:string|null;is_secret?:boolean;kind:string;valid_from?:number|null;valid_to?:number|null};
type Layer={id:string;project_id:string;visible:boolean;category:string};
const geographic=new Set(["biome","region","territory","landmark","settlement","kingdom","continent","world"]);
const active=(e:Entry,p:string,y:number|null)=>automaticContextAllowed(e,p,y)&&(y==null||e.end_year==null||e.end_year>=y);
export function ingredientLocations<T extends Entry>(input:{projectId:string;entryId:string;entries:readonly T[];edges:readonly Edge[];maps:readonly SourceMap[];placements:readonly Placement[];layers:readonly Layer[];year:number|null}){
 const {projectId,entryId,entries,edges,maps,placements,layers,year}=input,allowed=new Map(entries.filter(e=>active(e,projectId,year)).map(e=>[e.id,e]));
 if(!allowed.has(entryId))return {habitats:[],maps:[]};
 const habitats=[...new Set(edges.filter(e=>e.source_id===entryId&&["inhabits","located_within"].includes(e.rel_type)&&contextEdgeActive(e,projectId,year)).map(e=>e.target_id))].flatMap(id=>{const e=allowed.get(id);return e&&geographic.has(e.type)?[e]:[];}).sort((a,b)=>a.name.localeCompare(b.name));
 const eligible=new Map(maps.filter(m=>eligibleMap(m,maps,entries,projectId)&&(!m.lore_entry_id||allowed.has(m.lore_entry_id))).map(m=>[m.id,m]));
 const visibleLayers=new Set(layers.filter(l=>l.project_id===projectId&&l.visible&&l.category!=="fog").map(l=>l.id));
 const pins=placements.filter(f=>f.project_id===projectId&&f.lore_entry_id===entryId&&!f.is_secret&&["marker","area"].includes(f.kind)&&!!f.layer_id&&visibleLayers.has(f.layer_id)&&eligible.has(f.map_id)&&(year==null||((f.valid_from==null||f.valid_from<=year)&&(f.valid_to==null||f.valid_to>=year))));
 const mapped=[...new Set(pins.map(f=>f.map_id))].map(id=>({map:eligible.get(id)!,featureId:pins.find(f=>f.map_id===id)!.id,count:pins.filter(f=>f.map_id===id).length}));
 return {habitats,maps:mapped};
}
const responseRule=z.object({speciesId:z.string().uuid(),attribute:z.string().trim().min(1).max(50),percent:z.number().int().min(-100).max(100),note:z.string().max(400)}).strict();
const responseSchema=z.array(responseRule).max(40).refine(rows=>new Set(rows.map(r=>r.speciesId+":"+attributeKey(r.attribute))).size===rows.length,"Each species/attribute response must be unique.");
export type SpeciesResponse=z.infer<typeof responseRule>;
export const SPECIES_RESPONSE_KEY="_fictional_species_responses";
export function speciesCandidates<T extends Entry>(entries:readonly T[],projectId:string){return entries.filter(e=>e.type==="species"&&active(e,projectId,null)).sort((a,b)=>a.name.localeCompare(b.name));}
export function readSpeciesResponses(properties:unknown):SpeciesResponse[]{try{const r=responseSchema.safeParse(JSON.parse(loreFact(properties,SPECIES_RESPONSE_KEY)||"[]"));return r.success?r.data:[];}catch{return [];}}
export function writeSpeciesResponses(properties:Property[],rows:SpeciesResponse[],allowedIds:readonly string[]){const r=responseSchema.parse(rows);if(r.some(x=>!allowedIds.includes(x.speciesId)))throw Error("A selected species is unavailable.");return setLoreFact(properties,SPECIES_RESPONSE_KEY,JSON.stringify(r));}
export function speciesResponsePreview<T extends {label:string;value:number}>(scores:readonly T[],rules:readonly SpeciesResponse[],speciesId:string,allowedIds:readonly string[]){
 if(!allowedIds.includes(speciesId))return [];
 return scores.map(s=>{const rule=rules.find(r=>r.speciesId===speciesId&&attributeKey(r.attribute)===attributeKey(s.label));return {...s,base:s.value,value:Math.max(0,Math.min(100,Math.round(s.value*(1+(rule?.percent??0)/100)))),percent:rule?.percent??0,note:rule?.note??""};});
}
export function recordedIngredientValues(entries:readonly Entry[],projectId:string,subjectId:string,selections:readonly IngredientSelection[]){
 const allowed=ingredientCandidates(entries,projectId,subjectId),groups=new Map<string,{currency:string;total:number;count:number}>(),missing:string[]=[];
 for(const s of selections){const e=allowed.find(e=>e.id===s.entryId),p=e?ingredientSelectionProfile(e.properties,s.partId):null,m=p?.material;if(!m||m.value===null||!m.currency){missing.push(e?.name??"Unavailable ingredient");continue;}const key=attributeKey(m.currency),row=groups.get(key)??{currency:m.currency,total:0,count:0};row.total+=m.value;row.count++;groups.set(key,row);}
 return {groups:[...groups.values()],missing};
}
