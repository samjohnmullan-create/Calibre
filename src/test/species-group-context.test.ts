// @vitest-environment node
import {describe,it,expect} from "vitest";
import {populationContextCandidates,packPopulationSources,groundPopulationPlan,evidenceSource,groundedGroupDraftOutput,type PopulationSource,type GroundedGroupDraft} from "@/lib/ek/species-group-context";
import {cleanGroupPlan,applyGroupPlan} from "@/lib/ek/species-group-draft";
import {speciesQuestion,setSpeciesButtonChoices,readRaces,allowedSpeciesOptions,setRace} from "@/lib/ek/species-races";
const root={id:"species",name:"Tideglass",type:"species",mentions:["coast"]};
const catalog=[root,{id:"coast",name:"Western Coast",type:"region"},{id:"event",name:"Great Flood",type:"event",mentions:["species"]},{id:"person",name:"Marin",type:"character"},{id:"town",name:"Rivergate",type:"settlement"},{id:"hill",name:"Stone Hills",type:"biome"},{id:"lore",name:"Trade route",type:"road",summary:"The Tideglass use it."},{id:"irrelevant",name:"Wood",type:"flora"}];
const source=(id:string,body_text:string):PopulationSource=>({id,name:id,type:"region",body_text,reasons:["Connected lore"],properties:[{key:"Climate",value:"Cold and wet"}],deepDive:[],realmId:"world",startYear:120});
describe("Lore-driven population suggestions",()=>{
 it("includes saved mentions, reverse mentions, species members, linked lore and exact named places, not unrelated entries",()=>{
  const candidates=populationContextCandidates(catalog,root,"People fled to the Stone Hills.",["person"],[],["town"]);
  expect(candidates.map(c=>c.id)).toEqual(expect.arrayContaining(["coast","event","person","town","hill","lore"]));
  expect(candidates.map(c=>c.id)).not.toContain("irrelevant");
  expect(candidates.find(c=>c.id==="event")?.reasons).toContain("Mentions this species");
  expect(candidates.find(c=>c.id==="person")?.reasons).toContain("Recorded species member");
 });
 it("does not mistake substrings for named locations",()=>{
  expect(populationContextCandidates([root,{id:"wood",name:"Wood",type:"region"}],root,"Woodland",[],[],[])).toEqual([]);
 });
 it("preserves dates and actual written lore when the budget permits, and reports partial sources otherwise",()=>{
  const full=packPopulationSources([source("event","The population crossed the mountain pass after the flood.")],10000,"migration");
  expect(full.records[0]).toMatchObject({body_text:"The population crossed the mountain pass after the flood.",realmId:"world",startYear:120,partial:false});
  const bounded=packPopulationSources([source("event","long passage ".repeat(500))],500,"migration");
  expect(bounded.report[0]?.partial).toBe(true);
  expect(bounded.records[0]?.body_text).toBeUndefined();
 });
 it("verifies only exact quotations from supplied lore, not invented sources or passages, and retains approved species boundaries",()=>{
  const parent=setSpeciesButtonChoices([],speciesQuestion("Eyes")!,"Blue, Green, Silver");
  const model:GroundedGroupDraft={parentVariations:[],assumptions:[],groups:[{
   name:"Highlanders",kind:"race",description:"An isolated group in the uplands.",traits:[{key:"Eyes",value:"Blue and green",variation:{mode:"choices",options:["Blue","Green"],min:null,max:null,unit:""},reason:"Existing permitted variation"}],
   rationale:"A recorded migration suggests a possible regional population.",evidence:[{sourceId:"event",quote:"crossed the mountain pass"},{sourceId:"secret",quote:"invented hidden record"},{sourceId:"event",quote:"a nonexistent migration"}],creativeAssumptions:["Isolation led to a distinct population."]
  }]};
  expect(groundedGroupDraftOutput.safeParse(model).success).toBe(true);
  const plan=cleanGroupPlan(parent,"Tideglass",model,1,"race"),record=source("event","They crossed the mountain pass after the flood.");
  const grounding=groundPopulationPlan(plan,model,{sources:[],matched:1,omitted:0,notes:[]},[evidenceSource(record)]);
  expect(grounding.groups[0]?.evidence).toEqual([{sourceId:"event",name:"event",type:"region",quote:"crossed the mountain pass"}]);
  expect(grounding.groups[0]?.creativeAssumptions).toEqual(["Isolation led to a distinct population."]);
  expect(grounding.notes).toContain("Highlanders: an unsupported source quotation was omitted.");
  const stored=applyGroupPlan(parent,plan,[],["group:0"],()=>"group");
  expect(allowedSpeciesOptions("Eyes",stored,setRace([],readRaces(stored)[0]!))).toEqual(["Blue","Green"]);
  const forbidden={...model,groups:[{...model.groups[0]!,traits:[{...model.groups[0]!.traits[0]!,variation:{mode:"choices" as const,options:["Pink"],min:null,max:null,unit:""}}]}]};
  expect(cleanGroupPlan(parent,"Tideglass",forbidden,1,"race").groups[0]?.traits).toEqual([]);
 });
});
