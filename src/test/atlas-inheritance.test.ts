import {describe,it,expect} from "vitest";
import {reviewInheritedFeatures,copyInheritedFeature} from "@/lib/ek/atlas-inheritance";
import type {Feature} from "@/lib/ek/api";
const parent={id:"p",project_id:"project",realm_id:"world",parent_map_id:null,calibration_status:"uncalibrated",transform:null},child={...parent,id:"c",parent_map_id:"p",calibration_status:"calibrated",transform:[.5,0,.25,0,.5,.25]};
const e={id:"road",project_id:"project",realm_id:"world",name:"Road",is_secret:false,properties:[]},layer={id:"l",project_id:"project",visible:true,locked:false,category:"infrastructure"};
const f={id:"f",project_id:"project",map_id:"p",lore_entry_id:"road",kind:"line",geometry:[[0,.5],[1,.5]],style:{history_group:"parent-history",region_feature_id:undefined},layer_id:"l",valid_from:10,valid_to:20,is_secret:false,sort:1} as Feature;
const review=(dest:Feature[]=[],m=child,l=layer)=>reviewInheritedFeatures(parent,m,[f],dest,[e],[l]);
describe("reviewed inheritance",()=>{
 it("clips crossing routes and retains identity and dates, not parent-only history",()=>{const item=review().items[0]!;expect(item.status).toBe("ready");expect(item.geometry).toEqual([[0,.5],[1,.5]]);const c=copyInheritedFeature(item,"c","new","now",2);expect(c.map_id).toBe("c");expect(c.valid_from).toBe(10);expect(c.style.history_group).toBeUndefined();expect(f.geometry).toEqual([[0,.5],[1,.5]]);});
 it("does not duplicate a local feature with an overlapping period",()=>{expect(review([{...f,id:"other",map_id:"c"}]).items[0].status).toBe("existing");expect(()=>copyInheritedFeature(review([{...f,id:"other",map_id:"c"}]).items[0],"c","new","now",1)).toThrow();});
 it("requires calibration and visible unlocked layers",()=>{expect(review([],{...child,calibration_status:"approximate"}).error).toBeTruthy();expect(review([],child,{...layer,locked:true}).items).toEqual([]);});
});
