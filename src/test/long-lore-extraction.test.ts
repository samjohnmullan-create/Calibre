import {describe,it,expect} from "vitest";
import {extractVisualLore,boundedVisualLore,MAX_LORE_SCAN_CHARS} from "@/lib/ek/long-lore-extraction";
import {visualLoreContext,MAX_VISUAL_LORE_CHARS} from "@/lib/ek/visual-lore";
import {setVisualDNALock} from "@/lib/ek/visual-dna";
import {emptyMarking,upsertMarking} from "@/lib/ek/anatomical-markings";
const filler="The council debated the treaty and deferred the vote. ".repeat(1000);
describe("Long-lore visual extraction",()=>{
 it("scans the entire narrative and retains verbatim passages at the end",()=>{
 const text="Her eyes were amber. "+filler+"A silver crescent scar sits below her left eye.";
 const result=extractVisualLore(text);expect(result.text).toContain("Her eyes were amber.");expect(result.text).toContain("A silver crescent scar sits below her left eye.");expect(result.text).not.toContain("council");expect(result.sourceChars).toBe(text.length);expect(result.passagesScanned).toBeGreaterThan(1000);
 });
 it("keeps shorter sources unfiltered in the direct profile",()=>{
 const text="She chaired the council. Her eyes were amber.";
 const prompt=visualLoreContext({name:"A",type:"character",body_text:text});
 expect(prompt).toContain(text);expect(prompt).not.toContain('"loreExtraction":');
 });
 it("retains full structured canon and locked markings during oversized prose extraction",()=>{
 const properties=upsertMarking(setVisualDNALock([{key:"Eyes",value:"Blue"}],"Eyes","Amber"),{...emptyMarking("a"),location:"Left cheek",locked:true});
 const prompt=visualLoreContext({name:"A",type:"character",body_text:filler+"Her hair is silver.",properties},{name:"Elf",body_text:filler+"Their ears are pointed.",properties:[{key:"Skin tone",value:"Green"}]});
 const data=JSON.parse(prompt.slice(prompt.indexOf("\n")+1));
 expect(data.subject.lore).toContain("Her hair is silver.");expect(data.species.lore).toContain("Their ears are pointed.");expect(data.lockedTraits).toEqual([{key:"Eyes",value:"Amber"}]);expect(data.anatomicalMarkings[0]).toMatchObject({location:"Left cheek",locked:true});expect(data.loreExtraction.subject.sourceChars).toBeGreaterThan(MAX_VISUAL_LORE_CHARS);
 });
 it("fails explicitly if structured facts or all visual passages cannot fit",()=>{
 expect(()=>visualLoreContext({name:"A",properties:[{key:"Anatomy",value:"x".repeat(MAX_VISUAL_LORE_CHARS)}]})).toThrow("too large");
 const many=Array.from({length:2000},(_,i)=>"The scar number "+i+" has a different shape.").join(" ");
 expect(()=>visualLoreContext({name:"A",body_text:many})).toThrow("too large");
 });
 it("reports the bounded excerpt size and does not cut sentences",()=>{
 const text=filler+"Her eyes were amber. Her hair was white.";
 const result=boundedVisualLore(text,22);expect(result.text).toBe("Her eyes were amber.");expect(result.retainedChars).toBe(result.text.length);
 expect(()=>extractVisualLore("x".repeat(MAX_LORE_SCAN_CHARS+1))).toThrow("too large");
 });
});
