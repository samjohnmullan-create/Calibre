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
