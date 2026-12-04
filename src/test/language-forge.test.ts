import {describe,it,expect} from "vitest";
import {appendLexicon,readLexicon,lookupGlossary,literalGloss} from "@/lib/ek/language-forge";
const original=[{key:"Lexicon",value:"Ancient dialect notes\nVára = star\nAel = water"},{key:"Sounds",value:"Open vowels"}];
describe("language forge",()=>{
 it("preserves legacy notes and existing facts",()=>{const p=appendLexicon(original,[{word:"Mira",meaning:"Moon"}]);expect(p).toContainEqual({key:"Lexicon",value:original[0]!.value+"\nMira = Moon"});expect(p).toContainEqual(original[1]);expect(readLexicon(p)).toHaveLength(3);});
 it("rejects duplicates and line injection",()=>{expect(()=>appendLexicon(original,[{word:"VÁRA",meaning:"Sun"}])).toThrow();expect(()=>appendLexicon(original,[{word:"a\nb",meaning:"x"}])).toThrow();});
 it("finds word and meaning; leaves unknowns untranslated",()=>{expect(lookupGlossary(original,"star")[0]?.word).toBe("Vára");expect(literalGloss(original,"Ael unknown")).toEqual([{token:"Ael",matches:["water"]},{token:"unknown",matches:[]}]);});
});
