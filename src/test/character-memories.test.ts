import {describe,it,expect} from "vitest";
import {readMemories,writeMemories,memoryAvailability,selectedMemoryContext,suggestSceneMemories,type CharacterMemory} from "@/lib/ek/character-memories";
const id="11111111-1111-4111-8111-111111111111",eventId="22222222-2222-4222-8222-222222222222";
const m:CharacterMemory={id,title:"The siege",kind:"Past event",year:105,age:20,eventId,account:"I remember smoke.",emotion:"Fear",effect:"Distrust",private:false};
const event={id:eventId,project_id:"w",name:"Siege",type:"event",start_year:104,end_year:105};
describe("character memories",()=>{it("preserves personal perspective and excludes future events",()=>{const p=writeMemories([],[m]);expect(readMemories(p)).toEqual([m]);expect(memoryAvailability(m,{year:104},[event],"w").ok).toBe(false);expect(memoryAvailability(m,{year:105},[event],"w").ok).toBe(true);expect(selectedMemoryContext(p,[id],{year:105},[event],"w")).toContain("I remember smoke.");});it("rejects private, foreign and historically undatable memories",()=>{expect(memoryAvailability({...m,private:true},{},[event],"w").ok).toBe(false);expect(memoryAvailability(m,{},[event],"other").ok).toBe(false);expect(memoryAvailability({...m,age:undefined,year:undefined,eventId:undefined},{historical:true},[],"w").ok).toBe(false);});});

it("recommends relevant, available memories and gives a reason without selecting them", () => {
  const linked = { ...m, id: "past" };
  const related = { ...m, id: "related", eventId: undefined, title: "Smoke on the horizon", year: 100 };
  const privateMemory = { ...m, id: "private", private: true };
  const future = { ...m, id: "future", year: 109 };
  const scene = { entryId: eventId, action: "Follow the smoke", direction: "A return to the siege" };
  const result = suggestSceneMemories([related, privateMemory, future, linked], { year: 106 }, [event], "w", scene, []);
  expect(result.map(({ memory }) => memory.id)).toEqual(["past", "related"]);
  expect(result[0].reason).toContain("scene’s event");
  expect(result[1].reason).toContain("smoke");
  expect(suggestSceneMemories([linked], { year: 106 }, [event], "w", scene, ["past"])).toEqual([]);
});
