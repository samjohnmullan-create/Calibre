import {PERSONALITY_FIELDS,personalityAtYear} from "@/lib/ek/character-personality";
import {describe,it,expect} from "vitest";
import {applyEventImpact,impactChoices,type ImpactReview} from "@/lib/ek/event-impact";
import {readMemories} from "@/lib/ek/character-memories";
import {readKnowledge} from "@/lib/ek/character-knowledge";
import {readAttitudes} from "@/lib/ek/character-attitudes";
const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const review:ImpactReview={eventId:id,eventName:"Exile",eventUpdatedAt:"v1",subjectUpdatedAt:"v1",year:10,targetId:other,suggestions:{memories:[{title:"Exile",kind:"Turning point",account:"I was sent away",emotion:"Angry",effect:"Distrust"}],knowledge:[{statement:"The king betrayed me",state:"Believes",source:"Rumour"}],attitudes:[{trust:0,affection:0,respect:10,fear:50,resentment:90,loyalty:0,reason:"Exile"}]}};
const makeId=()=>id;
describe("event impact approval",()=>{
 it("applies only selected records and preserves unrelated fields",()=>{const p=applyEventImpact([{key:"Age",value:"30"}],review,["m0"],makeId);expect(readMemories(p)[0]).toMatchObject({eventId:id,year:10});expect(readKnowledge(p)).toEqual([]);expect(p).toContainEqual({key:"Age",value:"30"});});
 it("keeps knowledge subjective and attitudes directional",()=>{const p=applyEventImpact([],review,["k0","a0"],makeId);expect(readKnowledge(p)[0]).toMatchObject({state:"Believes",learnedYear:10});expect(readAttitudes(p)[0]).toMatchObject({targetId:other,year:10,trust:0});});
 it("rejects duplicate dated snapshots and invalid selections",()=>{const p=applyEventImpact([],review,["a0"],makeId);expect(()=>applyEventImpact(p,review,["a0"],makeId)).toThrow();expect(()=>applyEventImpact([],review,["bad"],makeId)).toThrow();expect(impactChoices(review.suggestions)).toHaveLength(3);});
});

it("applies approved personality only to the recorded year",()=>{const dated={...review,suggestions:{...review.suggestions,personality:[{field:PERSONALITY_FIELDS[1].key,value:"Distrustful"}]}};const p=applyEventImpact([],dated,["p0"],makeId);expect(personalityAtYear(p,9)).toEqual([]);expect(personalityAtYear(p,10)[0]?.value).toBe("Distrustful");expect(personalityAtYear(p)).toEqual([]);expect(()=>applyEventImpact(p,dated,["p0"],makeId)).toThrow();});
