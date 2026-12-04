import {describe,it,expect} from "vitest";
import {fictionalBlend,emptyIngredient,writeIngredientProfile,approveProductProfile,productSnapshotStatus,preparationDependencyIssue,readIngredientProfile,applyIngredientProfileEdit,productScoresDerived,emptyMaterial} from "@/lib/ek/ingredient-profile";
import {emptyPreparation,writePreparation} from "@/lib/ek/natural-forge";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003",r="00000000-0000-4000-8000-000000000004";
const plant={id:a,project_id:"world",name:"Moonleaf",type:"flora",is_secret:false,properties:writeIngredientProfile([],{...emptyIngredient(),attributes:[{label:"Mana",value:60}],reactions:[{id:r,name:"Moonlight",kind:"convert",requires:{entryId:b,partId:null},attribute:"Mana",target:"Light",points:20}]})};
const partner={...plant,id:b,name:"Starroot",properties:writeIngredientProfile([],emptyIngredient())};
describe("fictional reactions and finished products",()=>{
 it("activates exact partner conversion and conserves abstract source points",()=>{expect(fictionalBlend([plant,partner],"world",c,[a]).results.map(x=>x.value)).toEqual([60]);const result=fictionalBlend([plant,partner],"world",c,[a,b]);expect(result.results.map(x=>[x.label,x.value])).toEqual([["Light",20],["Mana",40]]);expect(result.reactionTrace).toHaveLength(1);});
 it("does not use secret partners and rejects circular preparation dependencies",()=>{expect(fictionalBlend([plant,{...partner,is_secret:true}],"world",c,[a,b]).reactionTrace).toEqual([]);const linked={...partner,type:"artefact",properties:writePreparation([],{...emptyPreparation(),ingredientIds:[c]},[c])};expect(preparationDependencyIssue([plant,linked],"world",c,[b])).toMatch(/Circular/);});
 it("explicitly approves a product profile and detects direct source changes",()=>{const props=writePreparation([],{...emptyPreparation(),ingredientIds:[a,b]},[a,b]);const approved=approveProductProfile(props,[plant,partner],"world",c);expect(readIngredientProfile(approved)?.attributes).toEqual([{label:"Light",value:20},{label:"Mana",value:40}]);expect(productSnapshotStatus(approved,[plant,partner],"world",c)).toBe("current");expect(productSnapshotStatus(approved,[plant,{...partner,properties:[]}],"world",c)).toBe("stale");});
});

describe("one canonical ingredient profile",()=>{
 const material={...emptyMaterial(),rarity:"rare" as const,value:40,currency:"Silver crowns"};
 const modifiers=[{label:"Mana",kind:"enhance" as const,percent:10}];
 const reactions=[{id:r,name:"Resonance",kind:"synergy" as const,requires:{entryId:b,partId:null},attribute:"Mana",points:5}];
 const authored={...emptyIngredient(),material,modifiers,reactions,attributes:[{label:"Mana",value:1}]};
 it("reapproval changes only derived scores and preserves independently authored metadata and later-use interactions",()=>{
  const prep=writePreparation(writeIngredientProfile([],authored),{...emptyPreparation(),ingredientIds:[a,b]},[a,b]);
  const approved=approveProductProfile(prep,[plant,partner],"world",c);
  expect(readIngredientProfile(approved)).toEqual({...authored,attributes:[{label:"Light",value:20},{label:"Mana",value:40}]});
  expect(productScoresDerived(approved)).toBe(true);
  expect(productSnapshotStatus(approved,[plant,partner],"world",c)).toBe("current");
 });
 it("manual metadata edits cannot replace calculated product scores",()=>{
  const prep=writePreparation(writeIngredientProfile([],authored),{...emptyPreparation(),ingredientIds:[a,b]},[a,b]);
  const approved=approveProductProfile(prep,[plant,partner],"world",c);
  const next=applyIngredientProfileEdit(approved,{...authored,material:{...material,value:50},attributes:[{label:"Mana",value:99}]});
  expect(readIngredientProfile(next)?.attributes).toEqual([{label:"Light",value:20},{label:"Mana",value:40}]);
  expect(readIngredientProfile(next)?.material?.value).toBe(50);
  expect(productSnapshotStatus(next,[plant,partner],"world",c)).toBe("current");
 });
 it("applying an older score draft does not overwrite reactions added or removed in their dedicated editor",()=>{
  const current=writeIngredientProfile([],authored);
  const next=applyIngredientProfileEdit(current,{...emptyIngredient(),attributes:[{label:"Mana",value:70}]});
  expect(readIngredientProfile(next)?.reactions).toEqual(reactions);
  const removed=writeIngredientProfile(current,{...authored,reactions:[]});
  expect(readIngredientProfile(applyIngredientProfileEdit(removed,authored))?.reactions).toEqual([]);
 });
 it("ordinary ingredients retain manually editable scores",()=>{
  const next=applyIngredientProfileEdit(writeIngredientProfile([],authored),{...authored,attributes:[{label:"Mana",value:12}]});
  expect(productScoresDerived(next)).toBe(false);
  expect(readIngredientProfile(next)?.attributes).toEqual([{label:"Mana",value:12}]);
 });
});
