import type {Property} from "./api";
import {selectedSpeciesId,setSpeciesLink,setLoreFact} from "./visual-lore";
import type {LineagePerson} from "./character-lineage";
export function linkedPublicSpecies(person:LineagePerson,entries:LineagePerson[],projectId:string){
 return person.project_id===projectId&&!person.is_secret?entries.find(e=>e.project_id===projectId&&e.type==="species"&&!e.is_secret&&e.id===selectedSpeciesId(person.properties)):undefined;
}
export function mixedSpeciesParents(parents:LineagePerson[],entries:LineagePerson[],projectId:string){
 if(parents.length!==2||parents[0].id===parents[1].id)return [];
 const a=linkedPublicSpecies(parents[0],entries,projectId),b=linkedPublicSpecies(parents[1],entries,projectId);
 return a&&b&&a.id!==b.id?[a,b]:[];
}
export function applyHybridChoice(base:Property[],parents:LineagePerson[],entries:LineagePerson[],projectId:string,speciesId:string,recordAncestry:boolean):Property[]{
 const origins=mixedSpeciesParents(parents,entries,projectId);
 if(!origins.length||!recordAncestry)return base;
 let next=setLoreFact(base,"Ancestry",origins.map(e=>e.name).join(" × "));
 if(speciesId){
 const selected=entries.find(e=>e.id===speciesId&&e.type==="species"&&e.project_id===projectId&&!e.is_secret);
 if(!selected)throw new Error("Choose an available species in this world.");
 next=setSpeciesLink(next,selected);
 }return next;
}
