import {describe,expect,it} from "vitest";
import {selectedSpeciesId,setSpeciesLink,inheritedSpeciesFacts,setSpeciesTraitOverride,resetSpeciesTrait,withSpeciesDefaults,visualLoreContext,MAX_VISUAL_LORE_CHARS} from "@/lib/ek/visual-lore";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {figurePrompt} from "@/lib/ek/culture";
import {artworkPrompt,bodyForm} from "@/lib/ek/archetypes";
import {clothingPrompt} from "@/lib/ek/clothing";
const species={name:"Vaelari",type:"species",summary:"Long-lived forest people",body_text:"Species-specific lunar pigmentation.",properties:[{key:"Body form",value:"Humanoid"},{key:"Eyes",value:"Violet"},{key:"Skin tone",value:"Blue"},{key:"Sex",value:"Male"},{key:"Age",value:"400"},{key:"Figure image",value:"private/species.webp"}]};
const entry={name:"Tala",type:"character",summary:"Ranger",body_text:"a".repeat(6500)+" A silver crescent scar on the left cheek.",properties:[{key:"Eyes",value:"Green"},{key:"Sex",value:"Female"},{key:"_identity_marks",value:"Scar precisely on left cheek"},{key:"Art style",value:"Oil painting"},{key:"Heraldry",value:"Silver crescent"},{key:"_identity_face",value:"private/face.png"}]};
describe("Species-linked visual lore",()=>{
 it("links by ID, not name, preserving existing facts and custom values",()=>{const p=setSpeciesLink(entry.properties,{id:"abc",name:"Vaelari"});expect(selectedSpeciesId(p)).toBe("abc");expect(p).toContainEqual({key:"Sex",value:"Female"});expect(selectedSpeciesId(setSpeciesLink(p,null,"Human"))).toBe("");});
 it("inherits anatomy but never overwrites individual characteristics or copies files",()=>{const p=inheritedSpeciesFacts(entry.properties,species);expect(p).toContainEqual({key:"Skin tone",value:"Blue"});expect(p.map(x=>x.key)).not.toContain("Eyes");expect(p.map(x=>x.key)).not.toContain("Age");expect(p.map(x=>x.key)).not.toContain("Sex");expect(p.map(x=>x.key)).not.toContain("Figure image");expect(bodyForm(withSpeciesDefaults(entry,species))).toBe("Humanoid");});
 it("reads full lore, explicit identity fields, style and heraldry across core generators",()=>{const prompts=[figurePrompt(entry,"",{species}),artworkPrompt(entry,"",undefined,species),clothingPrompt(entry,"Everyday","Culture-led","",undefined,species)];for(const prompt of prompts){expect(prompt).toContain("A silver crescent scar on the left cheek");expect(prompt).toContain("Scar precisely on left cheek");expect(prompt).toContain("Female");expect(prompt).toContain("Oil painting");expect(prompt).toContain("Silver crescent");expect(prompt).toContain("Species-specific lunar pigmentation");expect(prompt).not.toContain("private/face.png");expect(prompt).not.toContain("private/species.webp");}});
 it("fails before silently clipping very large lore",()=>{expect(()=>visualLoreContext({...entry,body_text:"x".repeat(MAX_VISUAL_LORE_CHARS+1)},species)).toThrow("too large");});
 it("keeps a renamed species authoritative",()=>{const p=setSpeciesLink(entry.properties,{id:"abc",name:"Old Name"});const prompt=visualLoreContext({...entry,properties:p},species);expect(prompt).not.toContain("Old Name");expect(prompt).toContain("Vaelari");});
});

it("inherits custom, biological and cultural traits and allows exclusions to be reset",()=>{const custom={...species,properties:[...species.properties,{key:"Diet",value:"Herbivore"},{key:"Lunar resonance",value:"Strong"},{key:"Technology",value:"Bronze age"}]};const inherited=inheritedSpeciesFacts(entry.properties,custom);expect(inherited).toContainEqual({key:"Diet",value:"Herbivore"});expect(inherited).toContainEqual({key:"Lunar resonance",value:"Strong"});expect(inherited).toContainEqual({key:"Technology",value:"Bronze age"});const excluded=setSpeciesTraitOverride(entry.properties,"Diet","");expect(inheritedSpeciesFacts(excluded,custom).some(p=>p.key==="Diet")).toBe(false);expect(inheritedSpeciesFacts(resetSpeciesTrait(excluded,"Diet"),custom)).toContainEqual({key:"Diet",value:"Herbivore"});expect(inheritedSpeciesFacts(setSpeciesTraitOverride(entry.properties,"Skin tone","Green"),custom).some(p=>p.key==="Skin tone")).toBe(false);});

it("does not inherit adult measurements for explicitly juvenile characters",()=>{
 const properties=setSpeciesRule([],"Typical adult height",{mode:"range",min:160,max:200,typical:180,unit:"cm"});
 const linked={name:"Elf",properties};
 expect(inheritedSpeciesFacts([{key:"Life stage",value:"Adult"}],linked)).toContainEqual({key:"Height",value:"180 cm"});
 expect(inheritedSpeciesFacts([{key:"Life stage",value:"Child"}],linked).some(p=>p.key==="Height")).toBe(false);
 expect(withSpeciesDefaults({name:"Young elf",properties:[{key:"Life stage",value:"Infant"},{key:"Height",value:"55 cm"}]},linked).properties).toContainEqual({key:"Height",value:"55 cm"});
});
