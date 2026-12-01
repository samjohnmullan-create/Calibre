// @vitest-environment node
import {describe,it,expect} from "vitest";
import {inheritanceOutcomes,writeBloodlineRules,bloodlineRules,applyBloodlineSelection,chooseBloodlineOutcomes,compareBloodlines,phenotype,type BloodlineRule} from "@/lib/ek/bloodline";
import {loreFact} from "@/lib/ek/visual-lore";
const rule:BloodlineRule={key:"Magical abilities",variant:"Storm magic",baseline:"No storm magic",mode:"recessive",mutationRate:0,genotype:"Aa"};
const carrier=writeBloodlineRules([], [rule]);
describe("fictional bloodline",()=>{
 it("calculates recessive carrier crosses and preserves hidden variants",()=>{
  const outcomes=inheritanceOutcomes(rule,rule);
  expect(outcomes.map(o=>o.probability)).toEqual([.25,.5,.25]);
  expect(outcomes.map(o=>o.phenotype)).toEqual(["Storm magic","No storm magic","No storm magic"]);
  const child=applyBloodlineSelection([],carrier,carrier,{"Magical abilities":"Aa"});
  expect(bloodlineRules(child)[0].genotype).toBe("Aa");expect(loreFact(child,"Magical abilities")).toBe("No storm magic");
 });
 it("supports dominant, codominant and explicitly configured allele flips",()=>{
  expect(phenotype({...rule,mode:"dominant"},"Aa")).toBe("Storm magic");
  expect(phenotype({...rule,mode:"codominant"},"Aa")).toBe("Storm magic + No storm magic");
  const a={...rule,genotype:"AA" as const,mutationRate:100};
  expect(inheritanceOutcomes(a,a)).toEqual([{genotype:"aa",phenotype:"No storm magic",probability:1}]);
 });
 it("does not infer missing or incompatible parents and respects manual lore",()=>{
  expect(compareBloodlines(carrier,[])[0].outcomes).toEqual([]);
  expect(compareBloodlines(carrier,writeBloodlineRules([], [{...rule,variant:"Fire magic"}]))[0].outcomes).toEqual([]);
  const base=[{key:"Magical abilities",value:"Fire magic"}];
  expect(applyBloodlineSelection(base,carrier,carrier,{"Magical abilities":"AA"})).toEqual(base);
 });
 it("rolls valid outcomes and ignores impossible selections",()=>{
  expect(chooseBloodlineOutcomes(carrier,carrier,()=>.3)).toEqual({"Magical abilities":"Aa"});
  const fixed=writeBloodlineRules([], [{...rule,genotype:"aa"}]);
  expect(applyBloodlineSelection([],fixed,fixed,{"Magical abilities":"AA"})).toEqual([]);
 });
});
