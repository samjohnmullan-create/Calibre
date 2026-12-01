// @vitest-environment node
import {describe,it,expect} from "vitest";
import {lifeStages,saveLifeStage,removeLifeStage,stageProperties,stageDirection,cleanLifeStage,evolutionCaption} from "@/lib/ek/character-evolution";
import {setVisualDNALock,readVisualDNALocks} from "@/lib/ek/visual-dna";
import {loreFact} from "@/lib/ek/visual-lore";
import {prioritizeIdentity} from "@/lib/ek/character-identity";
const stage={id:"11111111-1111-4111-8111-111111111111",name:"Veteran",age:48,year:120,notes:"Weathered features",changes:{"Hair colour":"Grey"}};
describe("character evolution",()=>{
 it("stores sorted life stages without changing the canonical entry",()=>{
  const p=[{key:"Age",value:"25"}];
  const saved=saveLifeStage(saveLifeStage(p,stage),{...stage,id:"22222222-2222-4222-8222-222222222222",age:16,name:"Youth"});
  expect(lifeStages(saved).map(s=>s.age)).toEqual([16,48]);expect(loreFact(saved,"Age")).toBe("25");expect(lifeStages(removeLifeStage(saved,stage.id))).toHaveLength(1);
 });
 it("overrides specified locks only in a temporary generation profile",()=>{
  let p=[{key:"Age",value:"25"},{key:"Hair colour",value:"Black"},{key:"Eye colour",value:"Green"}];
  for(const f of [...p])p=setVisualDNALock(p,f.key,f.value);
  const next=stageProperties(p,stage);
  expect(loreFact(next,"Age")).toBe("48 years");expect(loreFact(next,"Hair colour")).toBe("Grey");expect(loreFact(p,"Age")).toBe("25");
  expect(readVisualDNALocks(next)).toContainEqual({key:"Eye colour",value:"Green"});
  expect(readVisualDNALocks(p)).toContainEqual({key:"Hair colour",value:"Black"});
 });
 it("validates age and refuses identity-changing fields",()=>{
  expect(cleanLifeStage({...stage,age:-1})).toBeNull();
  expect(cleanLifeStage({...stage,changes:{"Sex":"different","Species":"different","Hair colour":"Grey"}})?.changes).toEqual({"Hair colour":"Grey"});
  expect(stageDirection(stage)).toContain("fully clothed, non-sexual");expect(evolutionCaption(stage)).toContain(stage.id);
 });
 it("excludes historical images from default identity reference selection",()=>{
  const art=[{path:"w/gallery/evolution-a.jpg",label:"Life stage · Youth"},{path:"w/cover.jpg",label:"Cover"}];
  expect(prioritizeIdentity(art,[])).toEqual([art[1]]);
 });
});
