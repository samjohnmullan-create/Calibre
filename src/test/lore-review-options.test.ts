// @vitest-environment node
import {describe,it,expect} from "vitest";
import {loreReviewModelSchema,LORE_REVIEW_MODELS,reviewProperties,loreReviewScopeSchema} from "@/lib/ek/lore-review";
import {structuredModel} from "@/lib/ek/ai/seed.server";
describe("lore review options",()=>{
 it("accepts only explicit supported models and automatic routing",()=>{for(const m of LORE_REVIEW_MODELS){expect(loreReviewModelSchema.parse(m.id)).toBe(m.id);expect(structuredModel(m.id,"low",false)).toBe(m.id);}expect(loreReviewModelSchema.safeParse("unknown/model").success).toBe(false);});
 it("does not send hidden internal metadata or private memory records to generic lore review",()=>{expect(reviewProperties([{key:"_character_memories",value:"private"},{key:"_visual_dna",value:"data"},{key:"Species",value:"Elf"},{key:"Empty",value:""}])).toEqual([{key:"Species",value:"Elf"}]);});
 it("supports focused facts and optional full organisation",()=>{expect(loreReviewScopeSchema.parse("facts")).toBe("facts");expect(loreReviewScopeSchema.parse("full")).toBe("full");});
});
