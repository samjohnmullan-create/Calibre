import type {ArtworkSource} from "./artwork-reference";
import {artworkSpec,bodyForm,type EntryShape,type ArtworkSpec} from "./archetypes";
import {artStyleDirection,type ArtStyle} from "./artwork-controls";
import {readRaces,raceResolvedProperties,setRace,anatomyTraitIrrelevant,hiddenTraits,type RaceProfile} from "./species-races";
import {readSpeciesVisuals,type SpeciesVisual} from "./species-visual-library";
import {groupArtworkScope,artworkMatchesPopulation} from "./species-artwork-scope";
import {anatomyDiagramScope} from "./species-scientific-plate";
import {isReferenceSheetLabel} from "./reference-sheet";
import {loreFact,setLoreFact,visualLoreContext,type VisualLoreEntry} from "./visual-lore";
import {readSpeciesRules,setSpeciesRule} from "./species-questionnaire";
import type {Property} from "./api";
export {groupArtworkScope,groupArtworkPath,artworkMatchesPopulation} from "./species-artwork-scope";

export const GROUP_ART_LAYOUTS=["representative","portrait","diversity","habitat"] as const;
export type GroupArtLayout=typeof GROUP_ART_LAYOUTS[number];
export const GROUP_ART_LABELS:Record<GroupArtLayout,string>={representative:"Full-body representative",portrait:"Close-up representative",diversity:"Population variation lineup",habitat:"Group in its habitat"};
export type GroupArtworkOptions={lineageId:string;layout:GroupArtLayout};
export function groupArtworkEntry(parent:EntryShape,group:RaceProfile):EntryShape&{properties:Property[]}{
 const resolved=raceResolvedProperties(parent.properties,setRace([],group));
 // Biological population traits, not individual locks, scars, artwork or wardrobe
 // belonging to another representative. Open variation remains open.
 let properties=resolved.filter(p=>!p.key.startsWith("_")&&!/^(hidden truth|secrets?)$/i.test(p.key)&&!/^Deep dive · /i.test(p.key)&&!/(?:^| )image$|^wardrobe design$|^banner design$|^token style$|^clothing base figure$|^exports$/i.test(p.key));
 const rules=readSpeciesRules(resolved),ruleKeys=new Set(Object.keys(rules).map(k=>k.toLowerCase())),hidden=new Set(hiddenTraits(resolved).map(k=>k.toLowerCase()));
 properties=properties.filter(p=>!hidden.has(p.key.toLowerCase())&&!anatomyTraitIrrelevant(p.key,key=>loreFact(resolved,key))&&!ruleKeys.has(p.key.toLowerCase()));
 for(const [key,rule] of Object.entries(rules)){
  if(hidden.has(key.toLowerCase())||anatomyTraitIrrelevant(key,k=>loreFact(resolved,k)))continue;
  properties=setSpeciesRule(properties,key,rule);
 }
 properties=setLoreFact(setLoreFact(properties,"Species",parent.name),"Race",group.name);
 if(!loreFact(properties,"Body form")&&!loreFact(properties,"Body plan"))properties=setLoreFact(properties,"Body form",bodyForm(parent));
 return {name:group.name,type:"species",summary:group.description,body_text:[parent.summary,parent.body_text].filter(Boolean).join("\n\n"),properties};
}
export function groupArtworkSpec(entry:EntryShape,layout:GroupArtLayout):ArtworkSpec{
 const base=artworkSpec(entry);
 return {...base,transparent:false,label:"Population artwork",description:"Representative artwork of the selected population",size:layout==="diversity"||layout==="habitat"?"1536x1024":base.kind==="creature"?"1536x1024":"1024x1536"};
}
export function groupArtworkPrompt(entry:EntryShape,options:GroupArtworkOptions,style:ArtStyle,brief:string){
 const profile=visualLoreContext(entry);
 const composition:Record<GroupArtLayout,string>={
  representative:"Show one adult representative in a full-body view, all extremities visible with generous framing margins. Use a neutral setting.",
  portrait:"Show one adult representative close up, emphasising facial or species-appropriate sensory anatomy, natural colours and surface texture.",
  diversity:"Show three distinct adult representatives side by side at a consistent scale, fully visible with natural individual variation within the recorded population ranges. Do not duplicate a single face or body; do not combine incompatible variant traits into one individual.",
  habitat:"Show a few distinct adult representatives in a plausible habitat grounded in the recorded lore. Make their characteristic physical traits clear."
 };
 return {profile,prompt:["POPULATION ARTWORK: "+composition[options.layout],"Depict the selected fictional race, subspecies or lineage, not the parent species as a generic stereotype. Resolved population facts and allowed trait ranges take precedence over conflicting parent descriptions. Shared species biology stays intact. Open variation is not a mandatory trait; no single appearance defines the entire population. Use appropriate modest everyday clothing for humanoid subjects, natural anatomy for creatures, an opaque background, no text or labels.",artStyleDirection(style==="default"?"painted":style),brief.trim()?"Creator direction: "+brief.trim():"",profile].filter(Boolean).join("\n\n")};
}
/** Used by the UI and the server. Population references may be the group's own
 * saved illustrations or explicitly approved matching/general biological references.
 * Unclassified parent gallery pictures are not automatically used for a group. */
export function speciesArtworkSources(sources:readonly ArtworkSource[],properties:unknown,groupId="",strictGroup=false){
 const approved=readSpeciesVisuals(properties);
 const byPath=new Map(approved.map(v=>[v.path,v]));
 return sources.filter(s=>{
  const diagram=anatomyDiagramScope(s.path),approval=byPath.get(s.path),embedded=groupArtworkScope(s.path);
  if(diagram!==undefined)return false;
  if(strictGroup&&(isReferenceSheetLabel(s.label)||s.path.split("/").at(-1)?.startsWith("reference-sheet-")))return false;
  if(!artworkMatchesPopulation(s.path,approval?.raceId,groupId))return false;
  if(!strictGroup)return true;
  if(!groupId)return false;
  return embedded===groupId||!!approval&&(!approval.raceId||approval.raceId===groupId);
 }).sort((a,b)=>Number(groupArtworkScope(b.path)===groupId&&!!groupId||byPath.get(b.path)?.raceId===groupId&&!!groupId)-Number(groupArtworkScope(a.path)===groupId&&!!groupId||byPath.get(a.path)?.raceId===groupId&&!!groupId));
}
export function populationGallery(sources:readonly ArtworkSource[],properties:unknown,groupId:string){
 const approvals=readSpeciesVisuals(properties);
 return sources.filter(s=>anatomyDiagramScope(s.path)===undefined&&artworkMatchesPopulation(s.path,approvals.find(v=>v.path===s.path)?.raceId,groupId)&&(groupArtworkScope(s.path)===groupId||approvals.some(v=>v.path===s.path&&v.raceId===groupId)));
}
export function approvePopulationVisual(properties:Property[],path:string,groupId:string,metadata:Pick<SpeciesVisual,"category"|"sex"|"lifeStage"|"notes">):Property[]{
 if(!readRaces(properties).some(r=>r.id===groupId)||!artworkMatchesPopulation(path,undefined,groupId)||anatomyDiagramScope(path)!==undefined)throw Error("The population or its artwork is no longer available.");
 const current=readSpeciesVisuals(properties).find(v=>v.path===path);
 if(current?.raceId&&current.raceId!==groupId)throw Error("Artwork belongs to a different population.");
 // Preserve the one canonical species visual library used by Character Creator.
 const visual:SpeciesVisual={...metadata,path,raceId:groupId};
 return setSpeciesVisualsForPopulation(properties,visual);
}
import {setSpeciesVisuals} from "./species-visual-library";
function setSpeciesVisualsForPopulation(properties:Property[],visual:SpeciesVisual){return setSpeciesVisuals(properties,[...readSpeciesVisuals(properties).filter(v=>v.path!==visual.path),visual]);}
