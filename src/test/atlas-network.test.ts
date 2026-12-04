import {describe,it,expect} from "vitest";
import {mapNetworkFrame,crossMapNetwork,crossMapJourney} from "@/lib/ek/atlas-network";
import type {Feature} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
const root={id:"root",project_id:"p",name:"Root",parent_map_id:null,realm_id:"r",lore_entry_id:null,scale:"continent",span_km:1000,width:1000,height:1000,transform:null,calibration_status:"uncalibrated"};
const left={...root,id:"left",name:"Left",parent_map_id:"root",span_km:null,transform:[.5,0,0,0,1,0],calibration_status:"calibrated"};
const right={...left,id:"right",name:"Right",transform:[.5,0,.5,0,1,0]};
const e=(id:string,type:string)=>({id,project_id:"p",name:id,type,is_secret:false,properties:[],start_year:null,end_year:null});
const feature=(id:string,map_id:string,lore_entry_id:string,kind:string,geometry:Pt[])=>({id,map_id,lore_entry_id,kind,geometry,project_id:"p",style:{},layer_id:null,valid_from:null,valid_to:null}) as Feature;
const edge=(source_id:string,target_id:string)=>({project_id:"p",source_id,target_id,rel_type:"connects"});
const input={projectId:"p",rootId:"root",mapIds:["left","right"],maps:[root,left,right],entries:[e("a","settlement"),e("b","settlement"),e("c","settlement"),e("d","settlement"),e("road1","road"),e("road2","road")],features:[feature("a","left","a","marker",[[0,.5]]),feature("b1","left","b","marker",[[1,.5]]),feature("d","left","d","marker",[[.5,.5]]),feature("b2","right","b","marker",[[0,.5]]),feature("c","right","c","marker",[[1,.5]]),feature("r1","left","road1","line",[[0,.5],[1,.5]]),feature("r2","right","road2","line",[[0,.5],[1,.5]])],edges:[edge("road1","a"),edge("road1","d"),edge("road1","b"),edge("road2","b"),edge("road2","c")],layers:[],year:null};
describe("cross-map network",()=>{
 it("requires calibrated paths to a common root",()=>{expect(mapNetworkFrame([root,left],"left","p")?.project([1,.5])).toEqual([.5,.5]);expect(mapNetworkFrame([root,{...left,calibration_status:"approximate"}],"left","p")).toBeNull();});
 it("joins calibrated shared places and splits roads at explicit intermediate stops",()=>{const n=crossMapNetwork(input),r=crossMapJourney(n.legs,"a","c","foot");expect(r?.steps.map(s=>s.to)).toEqual(["d","b","c"]);expect(r?.km).toBeCloseTo(1000);});
 it("rejects inconsistent junctions and hidden roads",()=>{const n=crossMapNetwork({...input,features:input.features.map(f=>f.id==="b2"?{...f,geometry:[[.1,.5]]}:f)});expect(n.problems.length).toBeGreaterThan(0);expect(crossMapJourney(n.legs,"a","c","foot")).toBeNull();const secret=crossMapNetwork({...input,features:input.features.map(f=>f.id==="r2"?{...f,is_secret:true}:f)});expect(crossMapJourney(secret.legs,"a","c","foot")).toBeNull();});
});
