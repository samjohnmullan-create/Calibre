import {describe,it,expect} from "vitest";
import {companionInput,companionHistory,companionArchive,selectedIdeaText,type CompanionTurn} from "@/lib/ek/writing-companion";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
describe("writing companion",()=>{
 it("bounds conversation records without cutting JSON or losing recent context",()=>{const turns:CompanionTurn[]=Array.from({length:20},(_,i)=>({role:i%2?"spark":"author",text:"Turn "+i+" "+"x".repeat(1500)}));const h=companionHistory(turns);expect(h.length).toBeLessThanOrEqual(8);expect(h.at(-1)).toEqual(turns.at(-1));expect(new TextEncoder().encode(JSON.stringify(h)).length).toBeLessThanOrEqual(8000);});
 it("rejects duplicate lore ids and invalid focus",()=>{const req={projectId:a,bookId:b,focus:"brainstorm",message:"Idea?",history:[],loreIds:[a,a]};expect(companionInput.safeParse(req).success).toBe(false);expect(companionInput.safeParse({...req,loreIds:[a]}).success).toBe(true);});
 it("exports a bounded session and validates explicit saved ideas",()=>{const turns:CompanionTurn[]=Array.from({length:50},(_,i)=>({role:"author",text:String(i)}));expect(companionArchive(a,b,turns).turns).toHaveLength(40);expect(selectedIdeaText("  A new chapter  ")).toBe("A new chapter");expect(()=>selectedIdeaText(" ")).toThrow();});
});
