import {expect,it} from "vitest";
import {waterContributions,appendWaterContributions,elevationContribution} from "@/lib/ek/atlas-physical-contributions";
import type {MapRow} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
import {heightAt,type ElevationModel} from "@/lib/ek/elevation";
const parent={id:"p",project_id:"project",realm_id:"realm",width:1000,height:1000,image_path:"parent"} as MapRow;
const child={...parent,id:"c",image_path:"child",parent_map_id:"p",calibration_status:"calibrated",transform:[.4,0,.2,0,.4,.2]} as MapRow;
const land:Pt[][]=[[[0,0],[1,0],[1,1],[0,1]]];
const water={version:1 as const,sourceImagePath:"parent",rivers:[],lakes:[]};
const lake={name:"Lake",pts:[[.3,.3],[.7,.3],[.7,.7],[.3,.7]] as Pt[]};
it("projects reviewed large lakes, rejects repeats, local tiny details, and wrong worlds",()=>{
 const items=waterContributions(parent,child,water,{rivers:[],lakes:[lake]},land);
 expect(items[0].status).toBe("ready");expect(items[0].pts[0][0]).toBeCloseTo(.32);
 const saved=appendWaterContributions(water,items);
 expect(saved.lakes).toHaveLength(1);
 expect(waterContributions(parent,child,saved,{rivers:[],lakes:[lake]},land)[0].status).toBe("existing or conflict");
 expect(waterContributions(parent,{...child,realm_id:"another"},water,{rivers:[],lakes:[lake]},land)).toEqual([]);
 expect(waterContributions(parent,child,water,{rivers:[],lakes:[{name:"tiny",pts:[[.3,.3],[.3001,.3],[.3,.3001]]}]},land)[0].status).toBe("local");
});
it("feathers terrain at the parent scale, keeping the outside and child untouched",()=>{
 const baseline:ElevationModel={version:1,lowlandM:100,peaks:[],ridges:[],plateaus:[],notes:""};
 const raised={...baseline,lowlandM:1000};
 const result=elevationContribution(parent,child,baseline,raised,land,[])!;
 expect(result.changed).toBeGreaterThan(0);
 expect(heightAt(result.model,.4,.4)).toBeCloseTo(1000,0);
 expect(heightAt(result.model,.1,.1)).toBe(100);
 expect(baseline.sculpt).toBeUndefined();
 expect(elevationContribution(parent,{...child,calibration_status:"approximate"},baseline,raised,land,[])).toBeNull();
});
