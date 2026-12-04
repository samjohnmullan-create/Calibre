import {describe,it,expect} from "vitest";
import {atlasYear,mapIntegrity,featureYearAllowed,validMapTransform} from "@/lib/ek/atlas-integrity";
const root={id:"root",name:"Root",parent_map_id:null,realm_id:"r",image_path:"map.png",width:1000,height:500,coverage:null,transform:null,span_km:1000};
const child={...root,id:"child",parent_map_id:"root",span_km:null,coverage:[[.2,.2],[.4,.2],[.4,.4],[.2,.4]],transform:[.2,0,.2,0,.2,.2],calibration_status:"calibrated"};
describe("historical atlas and map integrity",()=>{
 it("accepts bounded historical years including zero and negatives",()=>{expect(atlasYear("0")).toBe(0);expect(atlasYear("-500")).toBe(-500);expect(atlasYear("")).toBeUndefined();expect(atlasYear("1.5")).toBeUndefined();expect(atlasYear(Infinity)).toBeUndefined();});
 it("combines feature and linked lore dates without revealing unavailable records",()=>{const e={id:"a",start_year:10,end_year:20,is_secret:false},f={lore_entry_id:"a",valid_from:5,valid_to:30};expect(featureYearAllowed(f,[e],15,false)).toBe(true);expect(featureYearAllowed(f,[e],25,false)).toBe(false);expect(featureYearAllowed(f,[],15,true)).toBe(false);expect(featureYearAllowed(f,[{...e,is_secret:true}],15,false)).toBe(false);});
 it("finds invalid calibration, inconsistent coverage and circular parents",()=>{expect(mapIntegrity([root,child])).toEqual([]);expect(validMapTransform([0,0,0,0,0,0])).toBeNull();expect(mapIntegrity([root,{...child,coverage:[[0,0],[1,0],[1,1]]}]).map(x=>x.code)).toContain("coverage-mismatch");expect(mapIntegrity([{...root,parent_map_id:"child"},child]).map(x=>x.code)).toContain("cycle");});
});
