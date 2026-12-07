// @vitest-environment node
import {describe,it,expect} from "vitest";
import {groupArtworkEntry,groupArtworkSpec,groupArtworkPrompt,groupArtworkPath,groupArtworkScope,populationGallery,speciesArtworkSources,approvePopulationVisual} from "@/lib/ek/species-group-artwork";
import {saveRace,setRace,setSpeciesTraitScope} from "@/lib/ek/species-races";
import {setSpeciesRule,readSpeciesRules} from "@/lib/ek/species-questionnaire";
import {loreFact} from "@/lib/ek/visual-lore";
import {matchingSpeciesVisuals,setSpeciesVisuals,readSpeciesVisuals,type SpeciesVisual} from "@/lib/ek/species-visual-library";
import {compileModelPrompt} from "@/lib/ek/ai/model-prompt";
const id="00000000-0000-4000-8000-000000000001";
const a={id:"coastal",name:"Coastal",kind:"race" as const,description:"River people",properties:[{key:"Skin tone",value:"Blue"},{key:"Arm count",value:"4"}]};
const b={...a,id:"mountain",name:"Mountain",description:"Mountain people",properties:[{key:"Skin tone",value:"Grey"}]};
const base=setSpeciesRule(setSpeciesTraitScope([{key:"Skin tone",value:"Green"},{key:"Arm count",value:"2"},{key:"Body plan",value:"Humanoid"}],"Arm count","species"),"Skin tone",{mode:"choice",options:["Green","Blue","Grey"],defaultValue:"Green"});
const p=saveRace(saveRace(base,a),b);
const entry={name:"Riverkin",type:"species",summary:"Aquatic people",properties:p};
const path=(group:string)=>groupArtworkPath("project","species",group,id);
const image=(path:string)=>({path,label:path});
const meta:Pick<SpeciesVisual,"category"|"sex"|"lifeStage"|"notes">={category:"General appearance",sex:"",lifeStage:"",notes:""};
describe("population artwork",()=>{
 it("uses permitted group differences without inheriting another population or overriding fixed biology",()=>{
 const e=groupArtworkEntry(entry,a);
 expect(loreFact(e.properties,"Skin tone")).toBe("Blue");expect(loreFact(e.properties,"Arm count")).toBe("2");
 const {prompt}=groupArtworkPrompt(e,{lineageId:a.id,layout:"diversity"},"photo","");
 expect(prompt).toContain("three distinct adult representatives");expect(prompt).toContain("Blue");expect(prompt).not.toContain("Mountain people");
 expect(compileModelPrompt(prompt,"tencent/hy-image-v3.5-preview")).toContain("Follow the requested number of subjects");
 expect(groupArtworkSpec(e,"diversity")).toMatchObject({transparent:false,size:"1536x1024"});
 });
 it("retains allowed open variation without sending the obsolete fixed trait as mandatory",()=>{
 const properties=setSpeciesRule(p,"Eyes",{mode:"choice",options:[]});
 const e=groupArtworkEntry({...entry,properties},a);
 expect(readSpeciesRules(e.properties).Eyes).toEqual({mode:"choice",options:[]});
 expect(loreFact(e.properties,"Eyes")).toBe("");
 });
 it("uses stable encoded IDs, including older names and unicode",()=>{
 const unusual="old / ñ-group";
 expect(groupArtworkScope(path(unusual))).toBe(unusual);
 expect(groupArtworkScope("project/cover.jpg")).toBeUndefined();
 });
 it("isolates galleries and references from other populations even without approvals",()=>{
 const sources=[image(path(a.id)),image(path(b.id)),image("general.jpg"),image("unclassified.jpg")];
 const approved=setSpeciesVisuals(p,[{...meta,path:"general.jpg",raceId:""}]);
 expect(populationGallery(sources,approved,a.id).map(s=>s.path)).toEqual([path(a.id)]);
 expect(speciesArtworkSources(sources,approved,a.id,true).map(s=>s.path)).toEqual([path(a.id),"general.jpg"]);
 expect(speciesArtworkSources(sources,approved).map(s=>s.path)).toEqual(["general.jpg","unclassified.jpg"]);
 expect(populationGallery(sources,saveRace(approved,{...a,name:"New name"}),a.id)).toHaveLength(1);
 });
 it("approves only the correct population and exposes that image to compatible character references",()=>{
 const props=approvePopulationVisual(p,path(a.id),a.id,meta);
 expect(readSpeciesVisuals(props)).toEqual([{...meta,path:path(a.id),raceId:a.id}]);
 expect(matchingSpeciesVisuals(props,setRace([],a)).map(v=>v.path)).toEqual([path(a.id)]);
 expect(matchingSpeciesVisuals(props,setRace([],b))).toEqual([]);
 expect(matchingSpeciesVisuals(props,[])).toEqual([]);
 expect(()=>approvePopulationVisual(p,path(a.id),b.id,meta)).toThrow();
 });
});
