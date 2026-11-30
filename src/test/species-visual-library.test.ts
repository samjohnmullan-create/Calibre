import {describe,it,expect} from "vitest";
import {matchingSpeciesVisuals,setSpeciesVisuals,readSpeciesVisuals,type SpeciesVisual} from "@/lib/ek/species-visual-library";
import {saveRace,setRace} from "@/lib/ek/species-races";
import {detachGalleryPaths,galleryLinkedPaths} from "@/lib/ek/gallery-cleanup";
import {referenceDirection} from "@/lib/ek/artwork-reference";
const race={id:"dark",name:"Dark Elf",description:"",properties:[]};
const base=(path:string,extra:Partial<SpeciesVisual>={}):SpeciesVisual=>({path,category:"General appearance",raceId:"",sex:"",lifeStage:"",notes:"",...extra});
const p=setSpeciesVisuals(saveRace([],race),[base("general"),base("race",{raceId:"dark"}),base("female",{sex:"Female"}),base("adult",{lifeStage:"Adult"}),base("specific",{raceId:"dark",sex:"Female",lifeStage:"Adult"}),base("male",{sex:"Male"}),base("unknown",{raceId:"missing"})]);
describe("Species visual library",()=>{
 it("prioritizes compatible race, sex and stage references",()=>{const refs=matchingSpeciesVisuals(p,setRace([{key:"Sex",value:"Female"},{key:"Life stage",value:"Adult"}],race));expect(refs[0].path).toBe("specific");expect(refs.map(v=>v.path)).toEqual(["specific","race","female","adult","general"]);});
 it("does not guess sex, race or stage from unspecified attributes",()=>{expect(matchingSpeciesVisuals(p,[]).map(v=>v.path)).toEqual(["general"]);});
 it("clears approved references when gallery paths are detached",()=>{expect(galleryLinkedPaths(null,p).has("general")).toBe(true);const next=detachGalleryPaths(null,p,["general"]);expect(readSpeciesVisuals(next.properties).some(v=>v.path==="general")).toBe(false);});
 it("distinguishes species anatomy from individual identity",()=>{const text=referenceDirection([{path:"person",label:"Face"},{path:"species",label:"Species anatomy reference",kind:"species"}]);expect(text).toContain("never copy their faces");expect(text).toContain("species context only");expect(text).not.toContain("same lore item");});
});
