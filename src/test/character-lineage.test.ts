// @vitest-environment node
import { describe,it,expect } from "vitest";
import { biologicalParents,parentTraitOptions,applyParentTraits,childSpeciesDefaults } from "@/lib/ek/character-lineage";
import { setSpeciesLink } from "@/lib/ek/visual-lore";
import { setVisualDNALock } from "@/lib/ek/visual-dna";
const species={id:"s",project_id:"w",name:"Elf",type:"species",properties:[]};
const a={id:"a",project_id:"w",name:"A",type:"character",properties:[...setSpeciesLink([],species),{key:"Eye colour",value:"Green"},{key:"Age",value:"30"},{key:"Scars, markings & distinctive features",value:"Injury"},{key:"_identity_face",value:"secret.png"}]};
const b={id:"b",project_id:"w",name:"B",type:"character",properties:[...setSpeciesLink([],species),{key:"Eye colour",value:"Blue"}]};
describe("character lineage",()=>{
 it("only uses biological same-world parents",()=>expect(biologicalParents("c",[{source_id:"a",target_id:"c",rel_type:"parent_of"},{source_id:"b",target_id:"c",rel_type:"adoptive_parent_of"}],[a,b],"w")).toEqual([a]));
 it("offers explicitly recorded hereditary traits, not age, scars, image paths or secret parents",()=>expect(parentTraitOptions([a,{...b,is_secret:true}],[species],"w")).toEqual([{parentId:"a",parentName:"A",key:"Eye colour",value:"Green"}]));
 it("applies only approved options and never overwrites existing or locked traits",()=>{
   const options=parentTraitOptions([a,b],[species],"w");
   expect(applyParentTraits([], [options[1]],options)).toEqual([{key:"Eye colour",value:"Blue"}]);
   const own=[{key:"Eye colour",value:"Brown"}];expect(applyParentTraits(own,options,options)).toEqual(own);
   const locked=setVisualDNALock([],"Eye colour","Grey");expect(applyParentTraits(locked,options,options)).toEqual(locked);
   expect(applyParentTraits([],[{...options[0],value:"Invented"}],options)).toEqual([]);
 });
 it("prefills shared species only, never guesses a mixed species",()=>{
   expect(childSpeciesDefaults([a,b],[species],"w")).toEqual(setSpeciesLink([],species));
   expect(childSpeciesDefaults([a,{...b,properties:[]}],[species],"w")).toEqual([]);
   expect(childSpeciesDefaults([a,a],[species],"w")).toEqual([]);
 });
});
