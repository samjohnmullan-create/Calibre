import {describe,it,expect} from "vitest";
import {recordedPlacementPeriod,placementOverlapIssue,locationConflicts} from "@/lib/ek/atlas-placement-history";
const feature=(id:string,year:number|null,x:number)=>({id,project_id:"p",map_id:"m",lore_entry_id:"a",kind:"marker",geometry:[[x,.5]],...recordedPlacementPeriod(year)});
const map={id:"m",project_id:"p",realm_id:"r",parent_map_id:null,transform:null,calibration_status:"uncalibrated",width:1000,height:1000};
describe("historical Atlas positions",()=>{
 it("records a selected local year and permits non-overlapping movements",()=>{expect(recordedPlacementPeriod(42)).toEqual({valid_from:42,valid_to:42});expect(placementOverlapIssue("character",feature("b",42,.8),[feature("a",41,.2)])).toBeNull();expect(placementOverlapIssue("character",feature("b",42,.8),[feature("a",42,.2)])).toBeTruthy();expect(placementOverlapIssue("flora",feature("b",42,.8),[feature("a",42,.2)])).toBeNull();});
 it("flags overlapping distinct positions but not dated movement or identical copies",()=>{const types=new Map([["a","character"]]);expect(locationConflicts([feature("a",42,.2),feature("b",42,.8)],[map],types)).toHaveLength(1);expect(locationConflicts([feature("a",41,.2),feature("b",42,.8)],[map],types)).toEqual([]);expect(locationConflicts([feature("a",42,.2),feature("b",42,.2)],[map],types)).toEqual([]);});
});
