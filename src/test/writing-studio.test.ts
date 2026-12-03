import { describe,it,expect } from "vitest";
import { sceneLengths,proseDocument,storyInput } from "@/lib/ek/story";
import { writingQuote,writingSettlement,coinsForCredits,sceneTokenBudget,WRITING_RATES } from "@/lib/ek/writing-pricing";
import { extractText } from "@/components/ek/LoreEditor";
import { wordCount } from "@/lib/ek/writing";
describe("Writing Studio length and costs",()=>{
 for(const target of [800,1500,2500,4000])it(`keeps the requested ${target}-word target across scenes`,()=>{
  const scenes=sceneLengths(target);expect(scenes.reduce((a,b)=>a+b,0)).toBe(target);expect(Math.max(...scenes)).toBeLessThanOrEqual(1200);
 });
 for(const mode of ["lite","thinking"] as const)it(`${mode} quotes cover every input byte and maximum output, thinking and service cost`,()=>{
  const q=writingQuote(4000,mode),rate=WRITING_RATES[mode];
  const cost=sceneLengths(4000).reduce((n,w)=>n+24000*rate.input+sceneTokenBudget(w,mode)*rate.output,0);
  expect(q.maximum).toBe(coinsForCredits(cost));expect(q.maximum).toBeGreaterThanOrEqual(q.estimate);
  expect(writingSettlement({mode,inputTokens:96000,outputTokens:sceneLengths(4000).reduce((n,w)=>n+sceneTokenBudget(w,mode),0),maximum:q.maximum,words:4000})).toBe(q.maximum);
 });
 it("returns all coins on failure, even after partial text",()=>expect(writingSettlement({mode:"thinking",inputTokens:24000,outputTokens:2000,maximum:100,words:500,failed:true})).toBe(0));
 it("charges less for a shorter completed generation",()=>{
  const q=writingQuote(2500,"thinking");expect(writingSettlement({mode:"thinking",inputTokens:1200,outputTokens:400,maximum:q.maximum,words:200})).toBeLessThan(q.maximum);
 });
 it("never settles above the displayed maximum",()=>expect(writingSettlement({mode:"thinking",inputTokens:999999,outputTokens:999999,maximum:30,words:800})).toBe(30));
 it("does not truncate a 4,000-word chapter to the lore excerpt limit",()=>{
  const text=Array.from({length:4000},()=>"storyteller").join(" ");
  expect(wordCount(extractText(proseDocument(text),Number.MAX_SAFE_INTEGER))).toBe(4000);
 });
 it("preserves the shared lore excerpt limit outside writing",()=>expect(extractText(proseDocument("x".repeat(24000))).length).toBe(20000));
 it("rejects requested lengths above the supported 4,000-word preset",()=>expect(storyInput.safeParse({chapterId:"00000000-0000-4000-8000-000000000001",action:"draft",words:4001}).success).toBe(false));
});
describe("Writing Studio lore exclusions",()=>{
 const chapterId="00000000-0000-4000-8000-000000000001";
 const loreId="00000000-0000-4000-8000-000000000002";
 it("keeps old requests compatible",()=>expect(storyInput.parse({chapterId,action:"draft"}).excludedLoreIds).toBeUndefined());
 it("preserves valid exclusions",()=>expect(storyInput.parse({chapterId,action:"draft",excludedLoreIds:[loreId]}).excludedLoreIds).toEqual([loreId]));
 it("rejects invalid IDs and oversized exclusion lists",()=>{
  expect(storyInput.safeParse({chapterId,action:"draft",excludedLoreIds:["invalid"]}).success).toBe(false);
  expect(storyInput.safeParse({chapterId,action:"draft",excludedLoreIds:Array(101).fill(loreId)}).success).toBe(false);
 });
});
