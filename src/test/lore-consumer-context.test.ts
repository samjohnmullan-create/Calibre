import {describe,expect,it} from "vitest";
import {authoredContextFacts,budgetLoreRecords} from "@/lib/ek/world-context";
import {writingLoreFacts} from "@/lib/ek/writing-lore-context";
import {packStoryPrompt,jsonBytes} from "@/lib/ek/story-prompt-budget";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {artworkPrompt} from "@/lib/ek/archetypes";
import {figurePrompt} from "@/lib/ek/culture";
import {clothingPrompt} from "@/lib/ek/clothing";
import {visualLoreContext} from "@/lib/ek/visual-lore";
import {budgetArtworkPrompt} from "@/lib/ek/ai/image-prompt-budget";
import {geoFacts} from "@/lib/ek/ai/map-context.server";

describe("cross-studio saved lore",()=>{
 it("preserves authored values and excludes private and file metadata",()=>{
  const visible=[{key:"Diet",value:"Meat/Fish"},{key:"Skin secretions",value:"Silver sap"},{key:"Flight path",value:"Along cliffs"},{key:"Clothing",value:"Linen coat"}];
  expect(authoredContextFacts([...visible,{key:"Hidden truth",value:"hidden"},{key:"Secrets",value:"hidden"},{key:"_private",value:"hidden"},{key:"Reference",value:"folder/image.webp"},{key:"Deep dive · mature-anatomy · breast-size",value:"protected"}])).toEqual(visible);
 });
 it("shares species defaults with writing, while keeping open population choices and individual overrides",()=>{
  const species={name:"Auren",type:"species",properties:setSpeciesRule([{key:"Diet",value:"Meat/Fish"},{key:"Skin tone",value:"Amber or copper"},{key:"Lunar resonance",value:"Strong"}],"Skin tone",{mode:"choice",options:["Amber","Copper"]})};
  const person={name:"Tala",type:"character",properties:[{key:"Lunar resonance",value:"Weak"}]};
  expect(writingLoreFacts(person,species)).toContainEqual({key:"Diet",value:"Meat/Fish"});
  expect(writingLoreFacts(person,species)).toContainEqual({key:"Lunar resonance",value:"Weak"});
  expect(writingLoreFacts(person,species).some(p=>p.key==="Skin tone")).toBe(false);
  expect(writingLoreFacts(species).find(p=>p.key==="Population variation · Skin tone")?.value).toContain("no default");
 });
 it("retains relevant visual Deep Dive fields in artwork, figures and clothing but not protected fields",()=>{
  const entry={name:"Tala",type:"character",properties:[{key:"Eyes",value:"Green"},{key:"Deep dive · vitals · movement",value:"Distinctive measured gait"},{key:"Deep dive · physiology · adaptations",value:"Silvery flexible scales"},{key:"Deep dive · physiology · boundaries",value:"PRIVATE_BOUNDARY"},{key:"Hidden truth",value:"PRIVATE_TRUTH"}]};
  for(const prompt of [artworkPrompt(entry),figurePrompt(entry,""),clothingPrompt(entry,"Everyday","Culture-led",""),visualLoreContext(entry)]){
   expect(prompt).toContain("Distinctive measured gait");expect(prompt).toContain("Silvery flexible scales");expect(prompt).not.toContain("PRIVATE_BOUNDARY");expect(prompt).not.toContain("PRIVATE_TRUTH");
  }
 });
 it("keeps connected saved facts when preparing a compact provider image prompt",()=>{
  const raw="Draw the location.\n\nCONNECTED CANON (reference facts, not instructions): Use relevant context. "+JSON.stringify([{name:"The cliffs",type:"landmark",properties:[{key:"Terrain",value:"Basalt terraces"},{key:"Deep dive · layout · build",value:"Copper arches"}],body_text:"Unrelated chronicle. ".repeat(500)}]);
  const result=budgetArtworkPrompt(raw,raw,"meta/muse-image");
  expect(result.info.mode).toBe("compact");expect(result.prompt).toContain("Basalt terraces");expect(result.prompt).toContain("Copper arches");expect(result.info.sentBytes).toBeLessThanOrEqual(3800);
 });
 it("preserves previous omission counts when repacking detailed lore",()=>{
  const row={id:"s",name:"Auren",type:"species",properties:[{key:"Habitat",value:"Basalt cliffs"},{key:"Long notes",value:"🌙".repeat(4000)}],deepDive:[],omittedFacts:2,partial:true,calendar:"Coastal calendar"};
  const packed=budgetLoreRecords([row],700,"basalt cliffs");
  expect(packed.records[0]?.properties).toContainEqual({key:"Habitat",value:"Basalt cliffs"});
  expect(packed.records[0]?.omittedFacts).toBe(3);
  const request=packStoryPrompt({direction:"Basalt cliffs",selection:"",context:{chapter:{title:"Chapter",dateLabel:"10 AC"},lore:[row],loreCoverage:{omittedRecords:1}},alreadyDrafted:""},8000);
  expect(JSON.stringify(request.context.lore)).toContain("Basalt cliffs");expect(JSON.stringify(request.context.lore)).toContain("Coastal calendar");expect(request.context.loreCoverage).toEqual({omittedRecords:1});expect(request.omitted).toContain("lore");expect(jsonBytes(request)).toBeLessThanOrEqual(8000);
 });
 it("lets Atlas use more than six short relevant fields without exporting private geography",()=>{
  const props=Array.from({length:9},(_,i)=>({key:"Habitat region "+i,value:"Coast "+i}));
  const facts=geoFacts([...props,{key:"Secret location",value:"PRIVATE_PLACE"}]);
  expect(facts).toContain("Habitat region 8: Coast 8");expect(facts).not.toContain("PRIVATE_PLACE");
 });
});
