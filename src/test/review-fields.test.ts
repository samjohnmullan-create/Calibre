// @vitest-environment node
import {describe,it,expect} from "vitest";
import {blankReviewFields,normaliseReviewValue,cleanReviewFieldFacts} from "@/lib/ek/review-fields";
import {reviewChoiceIds,mergeReviewFacts} from "@/lib/ek/lore-review";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {saveRace,setRace} from "@/lib/ek/species-races";
import {setVisualDNALock} from "@/lib/ek/visual-dna";
describe("review entry fields",()=>{
 it("includes appearance and questionnaire keys and protects filled or locked traits",()=>{
 const entry={name:"Winged people",type:"species",properties:setVisualDNALock([{key:"Stature",value:"Tiny"}],"Hair colour","Black")};
 const fields=blankReviewFields(entry);
 expect(fields.some(f=>f.key==="Build")).toBe(true);expect(fields.some(f=>f.key==="Stature")).toBe(false);expect(fields.some(f=>f.key==="Hair colour")).toBe(false);
 expect(fields.some(f=>f.key==="Typical adult height")).toBe(true);
 });
 it("normalises real UI options and rejects unknown fields, duplicates and restricted values",()=>{
 const fields=[{key:"Build",hint:"Build",options:["Athletic","Lithe"]},{key:"Distinctive features",hint:"Features",multi:true,options:["Horns"],restricted:true}];
 const facts=cleanReviewFieldFacts([{key:" build ",value:"athletic",evidence:"Athletic build"},{key:"Build",value:"Lithe",evidence:"Suggested — agile"},{key:"Distinctive features",value:"Wings",evidence:"Wings"},{key:"_internal",value:"bad",evidence:"bad"}],fields);
 expect(facts).toEqual([{key:"Build",value:"Athletic",evidence:"Athletic build"}]);
 expect(normaliseReviewValue({key:"Build",hint:"Build",options:["Lithe"]},"Slender")).toBe("Slender");
 expect(mergeReviewFacts([{key:"build",value:""}],facts)).toEqual([{key:"Build",value:"Athletic"}]);
 });
 it("selects all actionable choices, including new-entry dependencies but not warnings",()=>{
 const review={summary:"Summary",sections:[],facts:[{key:"Build",value:"Lithe",evidence:"Agile"}],mentions:[{entryId:"a",name:"A",evidence:"A"}],entries:[{key:"new:1",name:"B",type:"character",summary:"",text:"",evidence:"B"}],relationships:[{source:"a",target:"new:1",type:"knows",evidence:"Met"}],warnings:["Review date"]};
 expect(reviewChoiceIds(review)).toEqual(["summary","fact:0","mention:a","new:1","rel:0"]);
 });
});

it("constrains Spark's character measurements to the selected group range",()=>{
 const base=setSpeciesRule([],"Typical adult height",{mode:"range",min:150,max:200,unit:"cm"});
 const race={id:"coastal",name:"Coastal",description:"",properties:setSpeciesRule([],"Typical adult height",{mode:"range",min:170,max:185,unit:"cm"})};
 const species={name:"Elf",properties:saveRace(base,race)};
 const subject={name:"A",type:"character",properties:setRace([{key:"Life stage",value:"Adult"}],race)};
 const field=blankReviewFields(subject,species).find(f=>f.key==="Height")!;
 expect(field.range).toEqual({min:170,max:185,unit:"cm"});
 expect(normaliseReviewValue(field,"180 cm")).toBe("180 cm");
 expect(normaliseReviewValue(field,"175.5")).toBe("175.5 cm");
 for(const value of ["169 cm","186 cm","180 kg","unknown"])expect(normaliseReviewValue(field,value)).toBe("");
 expect(blankReviewFields({...subject,properties:[{key:"Life stage",value:"Child"}]},species).some(f=>f.key==="Height")).toBe(false);
});
it("does not ask Spark to fill unresolved conditional traits",()=>{
 const species={name:"Elf",properties:setSpeciesRule([],"Eyes",{mode:"conditional",conditions:[{field:"Life stage",equals:"Adult",value:"Violet"}]})};
 const entry={name:"A",type:"character",properties:[]};
 expect(blankReviewFields(entry,species).some(f=>f.key==="Eyes")).toBe(false);
});
