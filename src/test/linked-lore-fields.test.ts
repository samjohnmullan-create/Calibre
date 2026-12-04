import {describe,it,expect} from "vitest";
import {linkedFieldDefinitions,resolveLinkedFacts,linkedDossierProperties,linkedChoiceKey,linkedFactYears} from "@/lib/ek/linked-lore-fields";
const entries=[
 {id:"town",project_id:"world",name:"Silverport",is_secret:false},
 {id:"birth",project_id:"world",name:"Oldtown",is_secret:false},
 {id:"guild",project_id:"world",name:"Masons",is_secret:false},
 {id:"hidden",project_id:"world",name:"Secret refuge",is_secret:true},
 {id:"foreign",project_id:"elsewhere",name:"Foreign",is_secret:false},
];
const edges=[
 {id:"home",project_id:"world",source_id:"person",target_id:"town",rel_type:"resides_in",valid_from:12},
 {id:"birth",project_id:"world",source_id:"person",target_id:"birth",rel_type:"born_in"},
 {id:"membership",project_id:"world",source_id:"person",target_id:"guild",rel_type:"member_of"},
 {id:"hidden",project_id:"world",source_id:"person",target_id:"hidden",rel_type:"resides_in"},
 {id:"foreign",project_id:"world",source_id:"person",target_id:"foreign",rel_type:"resides_in"},
 {id:"wrongworld",project_id:"elsewhere",source_id:"person",target_id:"birth",rel_type:"resides_in"},
];
describe("linked lore facts",()=>{
 it("separates residence, birthplace and membership rather than inferring them from prose",()=>{
  const f=resolveLinkedFacts("character","person","world",[{key:"Home",value:"A travelling childhood"}],entries,edges);
  expect(f.find(x=>x.field.key==="Home")?.links.map(x=>x.entry.name)).toEqual(["Silverport"]);
  expect(f.find(x=>x.field.key==="Birthplace")?.links.map(x=>x.entry.name)).toEqual(["Oldtown"]);
  expect(f.find(x=>x.field.key==="Allegiance")?.links.map(x=>x.entry.name)).toEqual(["Masons"]);
  expect(f.find(x=>x.field.key==="Home")?.note).toBe("A travelling childhood");
 });
 it("reads changed names live and never mutates the existing note",()=>{
  const props=[{key:"Home",value:"Old name"},{key:"Age",value:"40"}];
  const renamed=entries.map(e=>e.id==="town"?{...e,name:"Newport"}:e);
  const facts=resolveLinkedFacts("character","person","world",props,renamed,edges);
  const view=linkedDossierProperties(props,facts);
  expect(view).toContainEqual({key:"Home",value:"Newport (12–…)"});
  expect(view).toContainEqual({key:"Age",value:"40"});
  expect(props[0].value).toBe("Old name");
 });
 it("uses correct inverse edges for owners, territory control and rulers",()=>{
  const owner={id:"person",project_id:"world",name:"Arthur",is_secret:false};
  for(const [type,key,rel] of [["artefact","Owner","owns"],["territory","Controlled by","controls"],["kingdom","Rulers","rules"]]){
   const facts=resolveLinkedFacts(type,"subject","world",[],[owner],[{id:"edge",project_id:"world",source_id:"person",target_id:"subject",rel_type:rel}]);
   expect(facts.find(f=>f.field.key===key)?.links[0]?.entry.name).toBe("Arthur");
   const field=linkedFieldDefinitions(type).find(f=>f.key===key)!;
   expect(linkedChoiceKey(field.rules[0])).toBe(rel+":in");
  }
 });
 it("does not expose hidden or foreign entries in the default projection",()=>{
  const base=resolveLinkedFacts("character","person","world",[],entries,edges);
  expect(base[0].links.map(x=>x.entry.id)).toEqual(["town"]);
  const editor=resolveLinkedFacts("character","person","world",[],entries,edges,true);
  expect(editor[0].links.map(x=>x.entry.id).sort()).toEqual(["hidden","town"]);
 });
 it("keeps authored notes when no visible relationship exists",()=>{
  const props=[{key:"Home",value:"An unnamed village"}];
  expect(linkedDossierProperties(props,resolveLinkedFacts("character","person","world",props,entries,[]))).toEqual(props);
 });
 it("keeps realm and dynasty, signature gear and ownership conceptually distinct",()=>{
  expect(linkedFieldDefinitions("ruler").map(f=>f.key)).toContain("Realm");
  expect(linkedFieldDefinitions("kingdom").map(f=>f.key)).not.toContain("Ruling dynasty");
  expect(linkedFieldDefinitions("character").map(f=>f.key)).not.toContain("Signature gear");
  expect(linkedFactYears({source_id:"a",target_id:"b",rel_type:"owns",valid_to:25})).toBe("…–25");
 });
});

describe("geographic linked facts",()=>{
 const places=[
  {id:"world",project_id:"p",name:"World",type:"world",is_secret:false},
  {id:"continent",project_id:"p",name:"West",type:"continent",is_secret:false},
  {id:"kingdom",project_id:"p",name:"Aster",type:"kingdom",is_secret:false},
  {id:"region",project_id:"p",name:"Woodlands",type:"region",is_secret:false},
  {id:"town",project_id:"p",name:"Silverport",type:"settlement",is_secret:false},
  {id:"person",project_id:"p",name:"A person",type:"character",is_secret:false},
  {id:"hidden",project_id:"p",name:"Hidden city",type:"settlement",is_secret:true},
 ];
 const edge=(id:string,source_id:string,target_id:string,rel_type="located_within")=>({id,project_id:"p",source_id,target_id,rel_type});
 it("uses direct geographic links without treating people or indirect places as contained geography",()=>{
  const edges=[edge("a","kingdom","continent"),edge("b","region","continent"),edge("c","town","region"),edge("d","person","continent"),edge("e","continent","world")];
  const facts=resolveLinkedFacts("continent","continent","p",[],places,edges);
  expect(facts.find(f=>f.field.key==="Realms")?.links.map(l=>l.entry.id)).toEqual(["kingdom"]);
  expect(facts.find(f=>f.field.key==="Contained places")?.links.map(l=>l.entry.id)).toEqual(["region"]);
  expect(facts.find(f=>f.field.key==="Containing places")?.links.map(l=>l.entry.id)).toEqual(["world"]);
 });
 it("requires an explicit capital relationship rather than residence or containment",()=>{
  const links=[edge("a","town","kingdom"),edge("b","person","kingdom","rules")];
  const note=[{key:"Capital",value:"Old unlinked capital note"}];
  expect(resolveLinkedFacts("kingdom","kingdom","p",note,places,links).find(f=>f.field.key==="Capital")?.links).toEqual([]);
  const facts=resolveLinkedFacts("kingdom","kingdom","p",note,places,[...links,{...edge("c","town","kingdom","capital_of"),valid_from:50}]);
  expect(linkedDossierProperties(note,facts)).toContainEqual({key:"Capital",value:"Silverport (50–…)"});
  expect(facts.find(f=>f.field.key==="Capital")?.note).toBe("Old unlinked capital note");
 });
 it("shows inverse capital links and excludes wrong-type or hidden endpoints",()=>{
  const links=[edge("a","town","kingdom","capital_of"),edge("b","person","kingdom","capital_of"),edge("c","hidden","kingdom","capital_of")];
  const facts=resolveLinkedFacts("kingdom","kingdom","p",[],places,links);
  expect(facts.find(f=>f.field.key==="Capital")?.links.map(l=>l.entry.id)).toEqual(["town"]);
  expect(resolveLinkedFacts("settlement","town","p",[],places,links).find(f=>f.field.key==="Capital of")?.links.map(l=>l.entry.id)).toEqual(["kingdom"]);
 });
 it("keeps control and geographic containment separate, with no duplicated contained-region lists",()=>{
  const links=[edge("a","region","kingdom"),edge("b","person","region","controls"),edge("c","town","kingdom")];
  const facts=resolveLinkedFacts("kingdom","kingdom","p",[{key:"Provinces",value:"Administrative details"}],places,links);
  expect(facts.find(f=>f.field.key==="Provinces")?.links.map(l=>l.entry.id)).toEqual(["region"]);
  expect(facts.find(f=>f.field.key==="Contained places")?.links.map(l=>l.entry.id)).toEqual(["town"]);
  expect(facts.find(f=>f.field.key==="Provinces")?.note).toBe("Administrative details");
 });
});
