import { describe, expect, it } from "vitest";
import { resolveWorldContext, budgetContext, rankContextNeighbors, authoredContextFacts, budgetLoreRecords } from "../lib/ek/world-context";
const entry = (id:string, extra = {}) => ({id,name:id,project_id:"world",is_secret:false,...extra});
const edge = (source_id:string,target_id:string,extra = {}) => ({source_id,target_id,project_id:"world",...extra});
const ids = (result: ReturnType<typeof resolveWorldContext>) => result.map(r=>r.entry.id);
describe("world context",()=>{
  it("traverses both directions without cycles, prioritizing seeds",()=>{
    expect(ids(resolveWorldContext([entry("a"),entry("b"),entry("c")],[edge("b","a"),edge("b","c"),edge("c","a")],{projectId:"world",seedIds:["a","a"]}))).toEqual(["a","b","c"]);
  });
  it("blocks secret and foreign entries and traversal through them",()=>{
    expect(ids(resolveWorldContext([entry("a"),entry("b",{is_secret:true}),entry("c"),entry("d",{project_id:"other"})],[edge("a","b"),edge("b","c"),edge("a","d")],{projectId:"world",seedIds:["a","d"]}))).toEqual(["a"]);
  });
  it("filters future entries and inactive edges",()=>{
    expect(ids(resolveWorldContext([entry("a"),entry("b",{start_year:20}),entry("c"),entry("d")],[edge("a","b"),edge("a","c",{valid_to:5}),edge("a","d",{valid_from:20})],{projectId:"world",seedIds:["a"],year:10}))).toEqual(["a"]);
  });
  it("bounds depth and result count",()=>{
    const entries=[entry("a"),entry("b"),entry("c")],edges=[edge("a","b"),edge("b","c")];
    expect(ids(resolveWorldContext(entries,edges,{projectId:"world",seedIds:["a"],maxDepth:1}))).toEqual(["a","b"]);
    expect(ids(resolveWorldContext(entries,edges,{projectId:"world",seedIds:["a"],limit:1}))).toEqual(["a"]);
  });
});

describe("expanded context",()=>{
  it("discovers mentions and backlinks and ranks matching neighbors",()=>{
    const entries=[entry("a",{mentions:["b"]}),entry("b"),entry("c",{mentions:["a"],summary:"ancient dragon"})];
    expect(ids(resolveWorldContext(entries,[],{projectId:"world",seedIds:["a"],query:"dragon"}))).toEqual(["a","c","b"]);
  });
  it("does not follow hidden mentions",()=>{
    expect(ids(resolveWorldContext([entry("a",{mentions:["b"]}),entry("b",{is_secret:true})],[],{projectId:"world",seedIds:["a"]}))).toEqual(["a"]);
  });
  it("keeps complete records within UTF-8 budget",()=>{
    const result=budgetContext(["🐉".repeat(20),"a","é"],12);
    expect(result).toEqual(["a","é"]);
    expect(new TextEncoder().encode(JSON.stringify(result)).length).toBeLessThanOrEqual(12);
  });
});

describe("authored field relevance",()=>{
  const entries=[entry("a"),entry("b",{properties:[{key:"Habitat",value:"volcanic cliffs"}]}),entry("c",{properties:[{key:"_internal",value:"volcanic cliffs"},{key:"Secrets",value:"volcanic cliffs"}]})];
  it("ranks specialist facts when summaries are empty",()=>{
    expect(rankContextNeighbors(entries,"volcanic cliffs").map(e=>e.id)).toEqual(["b","a","c"]);
  });
  it("uses specialist facts in graph traversal without indexing private fields",()=>{
    expect(ids(resolveWorldContext(entries,[edge("a","c"),edge("a","b")],{projectId:"world",seedIds:["a"],query:"volcanic cliffs"}))).toEqual(["a","b","c"]);
  });
});

describe("authored context facts",()=>{
  it("preserves measurements, selections, prose and fields beyond forty",()=>{
    const fields=[{key:"Speed",value:"40 km/h"},{key:"Diet",value:"Meat/Fish"},{key:"Habitat",value:"Land/water transition"},...Array.from({length:55},(_,i)=>({key:"Trait "+i,value:"Selected"}))];
    expect(authoredContextFacts(fields)).toEqual(fields);
  });
  it("excludes private metadata and media references without mutating source",()=>{
    const fields=[{key:"Secrets",value:"Hidden"},{key:"_settings",value:"Internal"},{key:"Reference",value:"folder/example.webp"},{key:"Habitat",value:"Coast"}];
    expect(authoredContextFacts(fields)).toEqual([fields[3]]);
    expect(fields).toHaveLength(4);
  });
});

describe("field-aware lore budgeting",()=>{
  it("retains oversized entry identity and relevant whole facts",()=>{
    const records=[{id:"a",name:"Species",type:"species",properties:[{key:"Long notes",value:"🐉".repeat(3000)},{key:"Habitat",value:"volcanic coast"}],deepDive:[]},{id:"b",name:"Place",type:"location",properties:[{key:"Climate",value:"Tropical"}],deepDive:[]}];
    const result=budgetLoreRecords(records,500,"volcanic coast");
    expect(result.records.map(r=>r.id)).toEqual(["a","b"]);
    expect(result.records[0]?.properties).toContainEqual({key:"Habitat",value:"volcanic coast"});
    expect(result.records[0]?.omittedFacts).toBe(1);
    expect(result.records[0]?.partial).toBe(true);
    expect(result.omittedRecords).toBe(0);
    expect(new TextEncoder().encode(JSON.stringify(result.records)).length).toBeLessThanOrEqual(500);
  });
  it("reports records that cannot fit even as identity stubs",()=>{
    const result=budgetLoreRecords([{id:"a",name:"Species",type:"species",properties:[],deepDive:[]}],2);
    expect(result.records).toEqual([]);
    expect(result.omittedRecords).toBe(1);
  });
});
