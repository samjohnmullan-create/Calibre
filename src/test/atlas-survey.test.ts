import {describe,it,expect} from "vitest";
import {atlasSurvey,mappedRoadLegs,recordedJourney} from "@/lib/ek/atlas-survey";
import type {Pt} from "@/lib/ek/geometry";
const e=(id:string,type:string)=>({id,name:id,type,project_id:"p",properties:[],is_secret:false});
const a=e("a","settlement"),b=e("b","settlement"),c=e("c","settlement"),r=e("r","road"),s=e("s","road");
const feat=(id:string,kind:string,geometry:Pt[])=>({id:"f"+id,project_id:"p",map_id:"m",lore_entry_id:id,kind,geometry});
const fs=[feat("a","marker",[[0,0]]),feat("b","marker",[[.5,0]]),feat("c","marker",[[1,0]]),feat("r","line",[[0,0],[.5,0]]),feat("s","line",[[.5,0],[1,0]])];
const edge=(source_id:string,target_id:string,rel_type="connects")=>({project_id:"p",source_id,target_id,rel_type});
const edges=[edge("r","a"),edge("r","b"),edge("s","b"),edge("s","c"),edge("a","b","trades_with")];
describe("mapped atlas survey",()=>{
 it("uses mapped canonical entries and date-scoped edges only",()=>{const result=atlasSurvey("p","m",[a,b,c,r,s],fs,edges,10);expect(result.trade.length).toBe(1);expect(atlasSurvey("p","m",[a,{...b,is_secret:true},c,r,s],fs,edges,10).trade).toEqual([]);expect(atlasSurvey("p","m",[a,b,c,r,s],fs.filter(f=>f.lore_entry_id!=="b"),edges,10).trade).toEqual([]);});
 it("builds a connected journey using explicit road geometry",()=>{const graph=mappedRoadLegs(atlasSurvey("p","m",[a,b,c,r,s],fs,edges),100,1,false);const route=recordedJourney(graph.legs,"a","c","foot");expect(route?.steps.length).toBe(2);expect(route?.km).toBeCloseTo(100);expect(recordedJourney(graph.legs,"a","c","ship")).toBeNull();});
 it("excludes ambiguous endpoint roads and avoids invented world distance",()=>{const graph=mappedRoadLegs(atlasSurvey("p","m",[a,b,c,r,s],fs,[...edges,edge("r","c")]),100,1,false);expect(graph.incomplete).toBe(1);expect(recordedJourney(graph.legs,"a","c","foot")).toBeNull();const world=mappedRoadLegs(atlasSurvey("p","m",[a,b,c,r,s],fs,edges),40000,1,true);expect(recordedJourney(world.legs,"a","c","foot")?.km).toBeNull();});
});
