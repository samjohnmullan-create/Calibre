// @vitest-environment node
import {describe,it,expect,vi,afterEach} from "vitest";
import {resolveParentalPair,parentalReferenceDirection,parentalBalanceDirection,supportsParentalReferences} from "@/lib/ek/parental-references";
import {generateOpenRouterArtwork} from "@/lib/ek/ai/openrouter-artwork.server";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
const a={id:"a",project_id:"w",name:"A",type:"character",properties:[{key:"_identity_face",value:"w/a.png"}]};
const b={id:"b",project_id:"w",name:"B",type:"ruler",properties:[{key:"_identity_face",value:"w/b.png"}]};
const edges=[{source_id:"a",target_id:"c",rel_type:"parent_of"},{source_id:"b",target_id:"c",rel_type:"parent_of"}];
afterEach(()=>vi.unstubAllGlobals());
describe("parental reference portraits",()=>{
 it("requires distinct same-world linked biological parents with approved faces",()=>{
  expect(resolveParentalPair("w","c",["b","a"],edges,[a,b]).map(p=>p.path)).toEqual(["w/b.png","w/a.png"]);
  expect(()=>resolveParentalPair("w","c",["a","a"],edges,[a,b])).toThrow();
  expect(()=>resolveParentalPair("w","c",["a","b"],[edges[0],{...edges[1],rel_type:"adoptive_parent_of"}],[a,b])).toThrow();
  expect(()=>resolveParentalPair("w","c",["a","b"],edges,[a,{...b,is_secret:true}])).toThrow();
  expect(()=>resolveParentalPair("w","c",["a","b"],edges,[a,{...b,properties:[]}])).toThrow();
  expect(()=>resolveParentalPair("w","c",["a","b"],edges,[a,{...b,properties:[{key:"_identity_face",value:"other/b.png"}]}])).toThrow();
 });
 it("only enables cloud models able to hold two parents and an optional child reference",()=>{
  expect(supportsParentalReferences(TENCENT_IMAGE_MODEL)).toBe(true);
  expect(supportsParentalReferences("recraft/recraft-v4")).toBe(false);
  expect(supportsParentalReferences(undefined)).toBe(false);
 });
 it("distinguishes family members and preserves offspring identity",()=>{
  const refs=[{path:"w/c",label:"Child"},{path:"w/a",label:"Parent A",kind:"parent" as const},{path:"w/b",label:"Parent B",kind:"parent" as const}];
  const prompt=parentalReferenceDirection(refs);
  expect(prompt).toContain("different individuals");expect(prompt).toContain("offspring's own approved face");expect(prompt).toContain("exactly ONE subject");
  expect(parentalBalanceDirection(20)).toContain("parent A");expect(parentalBalanceDirection(80)).toContain("parent B");
 });
 it("sends the separate parent images without Tencent same-person instructions",async()=>{
  const png=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]})));vi.stubGlobal("fetch",fetcher);
  const refs=["A","B"].map(label=>({path:"w/"+label,label:"Parent "+label,kind:"parent" as const,image:new Blob([label],{type:"image/png"})}));
  await generateOpenRouterArtwork("key","Portrait of a fictional offspring","1024x1536",false,refs,undefined,TENCENT_IMAGE_MODEL,{tencent:{referenceMode:"identity"}});
  const body=JSON.parse(fetcher.mock.calls[0][1].body);
  expect(body.input_references).toHaveLength(2);expect(body.prompt).toContain("FAMILY RESEMBLANCE");expect(body.prompt).not.toContain("Reference 1 supplies facial identity");
 });
});
