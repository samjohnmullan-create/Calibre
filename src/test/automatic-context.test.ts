import {describe,it,expect} from "vitest";
import {automaticContextAllowed,contextEdgeActive,rankContextNeighbors} from "@/lib/ek/world-context";
import {setCanonState} from "@/lib/ek/canon-status";
const base={id:"a",name:"Harbour",project_id:"world",is_secret:false,properties:[]};
describe("automatic context boundaries",()=>{
 it("permits only same-project public canon",()=>{expect(automaticContextAllowed(base,"world")).toBe(true);expect(automaticContextAllowed({...base,is_secret:true},"world")).toBe(false);expect(automaticContextAllowed(base,"other")).toBe(false);for(const state of ["draft","disputed","alternate"] as const)expect(automaticContextAllowed({...base,properties:setCanonState([],state)},"world")).toBe(false);});
 it("excludes future discoveries but retains historical facts",()=>{expect(automaticContextAllowed({...base,start_year:20},"world",10)).toBe(false);expect(automaticContextAllowed({...base,start_year:5},"world",10)).toBe(true);});
 it("checks relationship validity in both time directions",()=>{const edge={project_id:"world",source_id:"a",target_id:"b",valid_from:5,valid_to:10};expect(contextEdgeActive(edge,"world",5)).toBe(true);expect(contextEdgeActive(edge,"world",10)).toBe(true);expect(contextEdgeActive(edge,"world",4)).toBe(false);expect(contextEdgeActive(edge,"world",11)).toBe(false);expect(contextEdgeActive(edge,"other",8)).toBe(false);});
 it("prioritizes relevant neighbours deterministically",()=>{expect(rankContextNeighbors([base,{...base,id:"b",name:"Dragon",summary:"ancient dragon"}],"ancient dragon").map(e=>e.id)).toEqual(["b","a"]);});
});
