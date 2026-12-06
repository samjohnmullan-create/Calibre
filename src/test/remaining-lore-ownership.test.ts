import {describe,it,expect} from "vitest";
import {linkedFieldDefinitions,resolveLinkedFacts,satisfiedLinkedFieldKeys} from "@/lib/ek/linked-lore-fields";
import {relativeRelationshipChoices,relationshipTargetTypes} from "@/lib/ek/relationship-editor";
import {appendLexicon,editLexeme,readLexicon,unparsedLexiconLines} from "@/lib/ek/language-forge";
import {specialistEditorKeys,claimReaderField} from "@/lib/ek/lore-editor-fields";
import {economicEditorKeys} from "@/lib/ek/commerce-forge";
import {blankReviewFields} from "@/lib/ek/review-fields";
import {INSTRUMENT_FIELDS} from "@/lib/ek/instrument-forge";
const entry=(id:string,type:string)=>({id,type,name:id,project_id:"p",is_secret:false});
const edge=(source_id:string,target_id:string,rel_type:string)=>({id:source_id+target_id+rel_type,source_id,target_id,rel_type,project_id:"p"});
describe("remaining lore ownership",()=>{
 it("links speakers, faith and magic separately with typed inverse relationships",()=>{
  const entries=[entry("person","character"),entry("language","language"),entry("faith","religion"),entry("magic","magic")];
  const edges=[edge("person","language","speaks"),edge("person","faith","follows_faith"),edge("person","magic","practises_magic")];
  const facts=resolveLinkedFacts("character","person","p",[],entries,edges);
  expect(facts.find(f=>f.field.key==="Language")?.links[0]?.entry.id).toBe("language");
  expect(facts.find(f=>f.field.key==="Faith")?.links[0]?.entry.id).toBe("faith");
  expect(facts.find(f=>f.field.key==="Practised magic")?.links[0]?.entry.id).toBe("magic");
  expect(resolveLinkedFacts("language","language","p",[],entries,edges).find(f=>f.field.key==="Speakers")?.links[0]?.entry.id).toBe("person");
 });
 it("keeps leadership independent from membership and retains old leader notes",()=>{
  const entries=[entry("leader","character"),entry("member","character"),entry("faction","faction")];
  const facts=resolveLinkedFacts("faction","faction","p",[{key:"Leader",value:"Previous leader"}],entries,[edge("leader","faction","leads"),edge("member","faction","member_of")]);
  expect(facts.find(f=>f.field.key==="Leader")?.links.map(l=>l.entry.id)).toEqual(["leader"]);
  expect(facts.find(f=>f.field.key==="Leader")?.note).toBe("Previous leader");
  expect(facts.find(f=>f.field.key==="Members")?.links.map(l=>l.entry.id)).toEqual(["member"]);
 });
 it("preserves story cast separately from historic participants and ideas from confirmed events",()=>{
  const entries=[entry("person","character"),entry("story","story"),entry("event","event"),entry("idea","idea")];
  const edges=[edge("person","story","featured_in"),edge("person","event","participated_in"),edge("idea","event","idea_for")];
  expect(resolveLinkedFacts("story","story","p",[],entries,edges).find(f=>f.field.key==="Characters involved")?.links.map(l=>l.entry.id)).toEqual(["person"]);
  expect(resolveLinkedFacts("event","event","p",[],entries,edges).find(f=>f.field.key==="Participants")?.links.map(l=>l.entry.id)).toEqual(["person"]);
 });
 it("recognises a mutual deity rivalry from either endpoint",()=>{
  const entries=[entry("a","deity"),entry("b","deity")];
  expect(resolveLinkedFacts("deity","b","p",[],entries,[edge("a","b","rival_of")]).find(f=>f.field.key==="Rivals")?.links[0]?.entry.id).toBe("a");
 });
 it("validates typed endpoints even without a shortcut",()=>{
  const choices=relativeRelationshipChoices("all");
  expect(relationshipTargetTypes(choices.find(c=>c.key==="speaks:out")!,"character")).toEqual(["language"]);
  expect(relationshipTargetTypes(choices.find(c=>c.key==="speaks:out")!,"artefact")).toEqual([]);
  expect(relationshipTargetTypes(choices.find(c=>c.key==="leads:out")!,"ruler",["faction"])).toEqual(["faction"]);
 });
 it("preserves unparsed lexicon text when editing or removing words",()=>{
  const props=[{key:"Lexicon",value:"Old notes\nAel = water\nVara = star"},{key:"Sounds",value:"Open vowels"}];
  const changed=editLexeme(props,1,{word:"Ael",meaning:"river"},{word:"Ael",meaning:"water"});
  expect(readLexicon(changed)[0]?.meaning).toBe("river");
  expect(unparsedLexiconLines(changed)).toEqual(["Old notes"]);
  expect(editLexeme(changed,1,null,{word:"Ael",meaning:"river"})).toContainEqual({key:"Lexicon",value:"Old notes\nVara = star"});
  expect(()=>editLexeme(props,1,{word:"Vara",meaning:"river"},{word:"Ael",meaning:"water"})).toThrow();
  expect(()=>editLexeme(props,1,null,{word:"Ael",meaning:"wrong"})).toThrow();
  expect(appendLexicon(changed,[{word:"Mira",meaning:"Moon"}])).toContainEqual(props[1]);
  expect(specialistEditorKeys("language",[],[],[])).toContain("Lexicon");
 });
 it("reserves economic inputs only when defined or previously recorded, plus imports and exports",()=>{
  expect(economicEditorKeys(["Economy","Government"],[{key:"Wealth",value:"Rich"}])).toEqual(["Exports","Imports","Economy","Wealth"]);
 });
 it("displays an exact canonical reader field only once",()=>{
  const seen=new Set(["Language"]);
  expect(claimReaderField(seen,"Language")).toBe(false);
  expect(claimReaderField(seen,"Domain")).toBe(true);
  expect(claimReaderField(seen,"Domain")).toBe(false);
  expect(claimReaderField(seen,"Custom field")).toBe(true);
 });
 it("assigns distinct link fields across all remaining categories",()=>{
  for(const type of ["civilisation","faction","religion","deity","magic","instrument","artefact","event","language","story","lore","idea"]){
   const keys=linkedFieldDefinitions(type).map(f=>f.key);
   expect(keys.length).toBeGreaterThan(0);
   expect(new Set(keys).size).toBe(keys.length);
  }
 });
});

describe("cross-feature source of truth",()=>{
 it("excludes an already linked home from blank-field review while retaining unrelated fields",()=>{
  const facts=resolveLinkedFacts("character","a","p",[],[entry("town","settlement")],[edge("a","town","resides_in")]);
  const fields=blankReviewFields({name:"A",type:"character",properties:[]},null,satisfiedLinkedFieldKeys(facts));
  expect(fields.some(f=>f.key==="Home")).toBe(false);
  expect(fields.some(f=>f.key==="Occupation")).toBe(true);
 });
 it("uses Audio Studio as the editing home for every existing instrument design field",()=>{
  expect(specialistEditorKeys("instrument",[],[],[])).toEqual(INSTRUMENT_FIELDS.map(f=>f.key));
 });
});
