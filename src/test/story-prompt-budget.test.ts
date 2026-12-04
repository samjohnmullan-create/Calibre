import {describe,it,expect} from "vitest";
import {packStoryPrompt,jsonBytes} from "@/lib/ek/story-prompt-budget";
import {chapterStoryThreads,blankThread} from "@/lib/ek/story-tracker";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
describe("writing context budget",()=>{
 it("keeps valid JSON, whole records and the character context ahead of large lore",()=>{const character={id:a,knowledge:["known fact"]},large={id:b,body:"🌙".repeat(6000)},small={id:c,body:"known setting"};const r=packStoryPrompt({direction:"Continue",selection:"",context:{chapter:{title:"Chapter",prose:"a".repeat(12000)},personalContext:[character],lore:[large,small]},alreadyDrafted:""},8000);expect(jsonBytes(r)).toBeLessThanOrEqual(8000);expect(JSON.parse(JSON.stringify(r)).context.personalContext).toEqual([character]);expect(r.context.lore).toEqual([small]);expect(r.omitted).toContain("lore");});
 it("never cuts a Unicode character or emits an invalid bounded request",()=>{const r=packStoryPrompt({direction:"🌙".repeat(10000),selection:"\"".repeat(6000),context:{chapter:{prose:"end".repeat(4000)}},alreadyDrafted:""},8000);expect(jsonBytes(r)).toBeLessThanOrEqual(8000);expect(r.direction).not.toContain("\uFFFD");expect(JSON.parse(JSON.stringify(r))).toEqual(r);});
});
describe("chapter-aware story plans",()=>{
 const chapters=[{id:a,title:"Beginning",sort_order:1},{id:b,title:"Middle",sort_order:2},{id:c,title:"End",sort_order:3}];
 const rows=[{text:JSON.stringify({...blankThread,title:"Hidden door",setup:"Plant clue",development:"Secret passage",payoff:"Reveal the door",setupChapter:a,payoffChapter:c})}];
 it("keeps future payoffs out of ordinary prose context",()=>{const r=chapterStoryThreads(rows,chapters,b,[],[]);expect(r[0]?.setup).toBe("Plant clue");expect(r[0]?.payoff).toBeUndefined();expect(r[0]?.development).toBeUndefined();expect(chapterStoryThreads(rows,chapters,c,[],[])[0]?.payoff).toBe("Reveal the door");});
 it("allows future plan review in continuity and excludes inaccessible character links",()=>{expect(chapterStoryThreads(rows,chapters,b,[],[],true)[0]?.payoff).toBe("Reveal the door");const linked=[{text:JSON.stringify({...blankThread,title:"Arc",characterId:a,setupChapter:b})}];expect(chapterStoryThreads(linked,chapters,b,[a],[a])).toEqual([]);expect(chapterStoryThreads(linked,chapters,b,[],[])).toEqual([]);});
});
