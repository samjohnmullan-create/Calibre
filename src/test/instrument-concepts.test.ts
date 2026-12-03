import {describe,it,expect} from "vitest";
import {instrumentDraftSchema,applyInstrumentFields,instrumentDesignContext,instrumentVisualPrompt,tuningFrequencies,parseTuningIntervals} from "../lib/ek/instrument-design";
describe("Instrument concept and tuning",()=>{
 const draft={name:"Glass harp",summary:"A resonant harp",fields:[{key:"Timbre & dynamics" as const,value:"Glassy"},{key:"Tuning & range" as const,value:"Pentatonic"}]};
 it("applies reviewed fields without replacing unrelated facts",()=>{
  const p=[{key:"Secret",value:"Preserve"},{key:"Tuning & range",value:"Old tuning"}];
  expect(applyInstrumentFields(p,draft,["Timbre & dynamics"])).toEqual([...p,{key:"Timbre & dynamics",value:"Glassy"}]);
  expect(instrumentDraftSchema.safeParse({...draft,fields:[...draft.fields,draft.fields[0]]}).success).toBe(false);
  expect(instrumentDesignContext("Harp","",p).fields).toEqual([{key:"Tuning & range",value:"Old tuning"}]);
  expect(instrumentVisualPrompt("Harp","",p,"diagram")).not.toContain("Preserve");
 });
 it("calculates reference pitches and fractional semitone steps",()=>{
  const n=tuningFrequencies(69,[0,12,0.5]);expect(n[0].hz).toBe(440);expect(n[1].hz).toBe(880);expect(n[2].hz).toBeCloseTo(452.89,1);
  expect(parseTuningIntervals("0, 1.5, 12")).toEqual([0,1.5,12]);expect(()=>parseTuningIntervals("0, 99")).toThrow();
 });
});
