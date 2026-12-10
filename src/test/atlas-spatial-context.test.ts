import {describe,it,expect} from "vitest";
import {spatialContext,type SpatialEntry,type SpatialMap} from "@/lib/ek/atlas-spatial-context";
import type {Feature} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
import {packStoryPrompt} from "@/lib/ek/story-prompt-budget";
const entry=(id:string,type="settlement"):SpatialEntry=>({id,project_id:"p",name:id,type,is_secret:false,properties:[],start_year:null,end_year:null,realm_id:"r"});
const map:SpatialMap={id:"m",project_id:"p",name:"Map",parent_map_id:null,realm_id:"r",lore_entry_id:null,scale:"region",span_km:300,width:1000,height:1000,transform:null,calibration_status:"uncalibrated"};
const feature=(id:string,lore_entry_id:string,kind:string,geometry:Pt[],extra:Partial<Feature>={})=>({id,lore_entry_id,map_id:"m",project_id:"p",kind,geometry,style:{},layer_id:null,valid_from:null,valid_to:null,...extra}) as Feature;
const input={projectId:"p",maps:[map],entries:[entry("Town A"),entry("Town B"),entry("Road","road")],features:[feature("a","Town A","marker",[[.1,.5]]),feature("b","Town B","marker",[[.5,.5]]),feature("r","Road","line",[[.1,.5],[.3,.7],[.5,.5]])],edges:[{project_id:"p",source_id:"Road",target_id:"Town A",rel_type:"connects"},{project_id:"p",source_id:"Road",target_id:"Town B",rel_type:"connects"}],layers:[],seedIds:["Town A","Town B"],year:null};
const journey=(r:ReturnType<typeof spatialContext>)=>r.find(x=>x.kind==="journey");
describe("shared Atlas context for writing",()=>{
 it("distinguishes measured direct distance from the recorded route and travel pace",()=>{
  const j=journey(spatialContext(input));expect(j?.directKm).toBeCloseTo(120);expect(j?.routeKm).toBeCloseTo(169.71,2);expect(j?.travelDays.find(t=>t.method==="On foot")?.days).toBeCloseTo(5.66,2);expect(j?.routeNames).toEqual(["Road"]);
 });
 it("never guesses travel duration from direct distance or includes secret / historical roads",()=>{
  for(const road of [{is_secret:true},{valid_from:20},{layer_id:"hidden"}]){const j=journey(spatialContext({...input,year:10,features:input.features.map(f=>f.id==="r"?{...f,...road}:f)}));expect(j?.routeKm).toBeNull();expect(j?.travelDays).toEqual([]);}
  expect(journey(spatialContext({...input,entries:input.entries.map(e=>e.id==="Town B"?{...e,is_secret:true}:e)}))).toBeUndefined();
 });
 it("withholds ambiguous placements and distance without scale",()=>{
  expect(journey(spatialContext({...input,features:[...input.features,feature("duplicate","Town A","marker",[[.9,.9]])]}))).toBeUndefined();
  const j=journey(spatialContext({...input,maps:[{...map,span_km:null}]}));expect(j?.directKm).toBeNull();expect(j?.routeKm).toBeNull();expect(j?.travelDays).toEqual([]);
 });
 it("preserves complete spatial records inside the bounded writing prompt",()=>{
  const atlasContext=spatialContext(input),p=packStoryPrompt({direction:"Travel from Town A to Town B",selection:"",context:{atlasContext},alreadyDrafted:""},8000);expect(p.context.atlasContext).toEqual(atlasContext);
 });
});
