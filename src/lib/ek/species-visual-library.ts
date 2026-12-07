import {artworkMatchesPopulation,groupArtworkScope} from "./species-artwork-scope";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {selectedRaceId,readRaces} from "./species-races";
export const SPECIES_VISUAL_KEY="_species_visual_library";
export const VISUAL_CATEGORIES=["General appearance","Body anatomy","Facial anatomy","Natural colours","Distinctive features","Life stage"] as const;
export type SpeciesVisual={path:string;category:typeof VISUAL_CATEGORIES[number];raceId:string;sex:string;lifeStage:string;notes:string};
const norm=(s:string)=>s.trim().toLowerCase();
export function readSpeciesVisuals(properties:unknown):SpeciesVisual[]{
 try{const list=JSON.parse(loreFact(properties,SPECIES_VISUAL_KEY)||"[]");if(!Array.isArray(list))return [];
 const seen=new Set<string>();return list.flatMap(v=>{
 if(!v||typeof v.path!=="string"||!v.path||seen.has(v.path)||!VISUAL_CATEGORIES.includes(v.category))return [];
 const embedded=groupArtworkScope(v.path);if(embedded!==undefined&&v.raceId!==embedded)return [];
 seen.add(v.path);return [{path:v.path,category:v.category,raceId:typeof v.raceId==="string"?v.raceId:"",sex:typeof v.sex==="string"?v.sex:"",lifeStage:typeof v.lifeStage==="string"?v.lifeStage:"",notes:typeof v.notes==="string"?v.notes:""}];
 });}catch{return [];}
}
export function setSpeciesVisuals(properties:Property[],visuals:SpeciesVisual[]):Property[]{return setLoreFact(properties,SPECIES_VISUAL_KEY,visuals.length?JSON.stringify(visuals):"");}
export function removeSpeciesVisualPaths(properties:Property[],paths:readonly string[]):Property[]{
 const existing=readSpeciesVisuals(properties);if(!existing.some(v=>paths.includes(v.path)))return properties;
 return setSpeciesVisuals(properties,existing.filter(v=>!paths.includes(v.path)));
}
export function matchingSpeciesVisuals(species:unknown,individual:unknown):SpeciesVisual[]{
 const race=selectedRaceId(individual),sex=norm(loreFact(individual,"Sex")),stage=norm(loreFact(individual,"Life stage"));
 const races=readRaces(species);
 return readSpeciesVisuals(species).filter(v=>artworkMatchesPopulation(v.path,v.raceId,race)&&(!v.raceId||v.raceId===race&&races.some(r=>r.id===race))&&(!v.sex||norm(v.sex)===sex)&&(!v.lifeStage||norm(v.lifeStage)===stage))
 .sort((a,b)=>score(b)-score(a));
 function score(v:SpeciesVisual){return Number(!!v.raceId)*4+Number(!!v.sex)*2+Number(!!v.lifeStage)*2+Number(v.category==="General appearance");}
}
export function speciesVisualLabel(v:SpeciesVisual):string{return ["Species anatomy reference",v.category,v.notes].filter(Boolean).join(" · ");}
