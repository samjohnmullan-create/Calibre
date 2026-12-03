import {describe,it,expect} from "vitest";
import {INSTRUMENT_FIELDS,INSTRUMENT_GROUPS,instrumentLyriaPrompt} from "../lib/ek/instrument-forge";
describe("Instrument Designer",()=>{
 it("exposes every existing guided instrument field once",()=>{
  const keys=INSTRUMENT_GROUPS.flatMap(g=>[...g.keys]);
  expect([...keys].sort()).toEqual(INSTRUMENT_FIELDS.map(f=>f.key).sort());
  expect(new Set(keys).size).toBe(keys.length);
 });
 it("builds a bounded original musical audition from acoustic fields only",()=>{
  const p=instrumentLyriaPrompt([{key:"Timbre & dynamics",value:"Glassy chime"},{key:"Secrets",value:"Private history"}],"Moon harp");
  expect(p).toContain("Moon harp");expect(p).toContain("Glassy chime");expect(p).not.toContain("Private history");expect(p.length).toBeLessThanOrEqual(1600);
 });
});
