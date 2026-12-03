import {describe,it,expect} from "vitest";
import {INSTRUMENT_FIELDS,instrumentAuditionPrompt,instrumentSoundDescription} from "../lib/ek/instrument-forge";
import {soundPrompt,defaultSoundBrief} from "../lib/ek/sound-forge";
import {BUILTIN_TYPES} from "../lib/ek/lore-types";
import {BLUEPRINTS} from "../lib/ek/blueprints";
describe("Instrument Forge",()=>{
 it("registers instruments as first-class objects and reuses guided lore properties",()=>{
  expect(BUILTIN_TYPES.find(t=>t.key==="instrument")?.category).toBe("Objects");
  expect(BLUEPRINTS.instrument.fields.map(f=>f.key)).toEqual(INSTRUMENT_FIELDS.map(f=>f.key));
  expect(defaultSoundBrief("instrument").kind).toBe("instrument");
 });
 it("constructs a bounded isolated audition from approved fields only",()=>{
  const props=[{key:"Timbre & dynamics",value:"Bright glassy harmonics"},{key:"Playing technique",value:"Bow the crystal strings"},{key:"Secrets",value:"Private story"}];
  const prompt=instrumentAuditionPrompt(props,"Glass harp");
  expect(prompt).toContain("Bright glassy harmonics");expect(prompt).toContain("Bow the crystal strings");expect(prompt).not.toContain("Private story");expect(prompt.length).toBeLessThanOrEqual(450);
  expect(soundPrompt(defaultSoundBrief("instrument"),{name:"Glass harp",properties:props})).toBe(prompt);
  expect(instrumentSoundDescription(props)).not.toContain("Private story");
 });
});
