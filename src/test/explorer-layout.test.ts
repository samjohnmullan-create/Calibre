import {describe,it,expect} from "vitest";
import {separateNodes,overlaps,explorerPositions,graphNeighborhood,clusterGraph} from "@/lib/ek/explorer-layout";
describe("relationship explorer",()=>{
 it("gives every token and label room even in a dense graph",()=>{const ids=Array.from({length:80},(_,i)=>"n"+i);const p=separateNodes(ids,Object.fromEntries(ids.map(id=>[id,{x:0,y:0}])));for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)expect(overlaps(p[ids[i]!]!,p[ids[j]!]!)).toBe(false);});
 it("moves the neighbours during a drag without moving pinned nodes",()=>{const p=separateNodes(["a","b","c"],{a:{x:0,y:0},b:{x:0,y:0},c:{x:320,y:0}},new Set(["c"]),"a");expect(p.a).toEqual({x:0,y:0});expect(p.c).toEqual({x:320,y:0});expect(overlaps(p.a!,p.b!)).toBe(false);});
 it("keeps a dragged node away from a pinned item",()=>{const p=separateNodes(["a","b"],{a:{x:0,y:0},b:{x:0,y:0}},new Set(["b"]),"a");expect(p.b).toEqual({x:0,y:0});expect(overlaps(p.a!,p.b!)).toBe(false);});
 it("lays out focus at the centre and traverses only requested neighbours",()=>{const n=["a","b","c","d"].map(id=>({id,name:id,label:id,group:id==="a"?"world":"people"})),edges=[{source_id:"a",target_id:"b",rel_type:"x"},{source_id:"b",target_id:"c",rel_type:"x"},{source_id:"c",target_id:"missing",rel_type:"x"}];expect(graphNeighborhood(n,edges,"a",1,20).ids).toEqual(["a","b"]);expect(graphNeighborhood(n,edges,"a",2,2)).toEqual({ids:["a","b"],total:3});expect(explorerPositions(n,"a").a).toEqual({x:0,y:0});expect(clusterGraph(n,edges).edges).toHaveLength(1);});
});
