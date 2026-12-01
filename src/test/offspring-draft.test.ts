// @vitest-environment node
import { describe,it,expect } from "vitest";
import { offspringInput,cleanOffspringDraft,mergeOffspringTraits } from "@/lib/ek/offspring-draft";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
describe("offspring drafts",()=>{
 it("rejects a duplicated parent",()=>expect(offspringInput.safeParse({projectId:a,parentIds:[b,b],name:"",brief:"",model:"deepseek/deepseek-v4.1-flash"}).success).toBe(false));
 it("filters private keys, paths and duplicate traits",()=>expect(cleanOffspringDraft({name:"Child",summary:"A new character",lore:["Lore"],traits:[{key:"Eye colour",value:"Green"},{key:"eye colour",value:"Blue"},{key:"_identity_face",value:"private.png"},{key:"Hair colour",value:"https://example.com/x"}],assumptions:[]}).traits).toEqual([{key:"Eye colour",value:"Green"}]));
 it("keeps manual values and shared species over AI suggestions",()=>expect(mergeOffspringTraits([{key:"Species",value:"Elf"},{key:"Eye colour",value:"Green"}],[{key:"Species",value:"Hybrid"},{key:"Eye colour",value:"Blue"},{key:"Hair colour",value:"Silver"}])).toEqual([{key:"Species",value:"Elf"},{key:"Eye colour",value:"Green"},{key:"Hair colour",value:"Silver"}]));
});
