// @vitest-environment node
import {expect,it} from "vitest";
import {childOverviewTarget,detailOverviewFrame,detailOverviewDirection,targetInOverview,TILE_CONTINUITY} from "@/lib/ek/atlas-render-context";

it("expands only the reference, keeping the selected tile at its true location and scale",()=>{
 const target={x0:.4,y0:.3,x1:.6,y1:.5};
 const frame=detailOverviewFrame(target)!;
 expect(frame.x0).toBeCloseTo(.28);expect(frame.y0).toBeCloseTo(.18);
 expect(frame.x1).toBeCloseTo(.72);expect(frame.y1).toBeCloseTo(.62);
 const rect=targetInOverview(target,frame);
 expect(rect.x0).toBeCloseTo(.6/2.2);expect(rect.y0).toBeCloseTo(.6/2.2);
 expect(rect.x1).toBeCloseTo(1.6/2.2);expect(rect.y1).toBeCloseTo(1.6/2.2);
 expect(target).toEqual({x0:.4,y0:.3,x1:.6,y1:.5});
 expect(detailOverviewDirection(target)).toContain("LAST REFERENCE");
 expect(detailOverviewDirection(target)).toContain("27.27,27.27,72.73,72.73%");
 expect(detailOverviewDirection(target)).toContain("Output ONLY that rectangle");
 expect(TILE_CONTINUITY).toContain("Never close, recenter, squeeze or duplicate");
});
it("clamps at the parent boundary and never invents neighbouring geography",()=>{
 const target={x0:0,y0:.8,x1:.2,y1:1},frame=detailOverviewFrame(target)!;
 expect(frame.x0).toBe(0);expect(frame.y1).toBe(1);
 expect(frame.x1).toBeCloseTo(.32);expect(frame.y0).toBeCloseTo(.68);
 expect(targetInOverview(target,frame).x0).toBe(0);
 expect(detailOverviewFrame({x0:0,y0:0,x1:1,y1:1})).toBeNull();
 expect(detailOverviewFrame({x0:-1,y0:0,x1:1,y1:1})).toBeNull();
});
it("uses only calibrated axis-aligned physical child registration",()=>{
 const map={parent_map_id:"parent",calibration_status:"calibrated",transform:[.2,0,.3,0,.4,.1]};
 const r=childOverviewTarget(map)!;
 expect(r.x0).toBeCloseTo(.3);expect(r.y0).toBeCloseTo(.1);expect(r.x1).toBeCloseTo(.5);expect(r.y1).toBeCloseTo(.5);
 expect(childOverviewTarget({...map,transform:[.2,.1,.3,0,.4,.1]})).toBeNull();
 expect(childOverviewTarget({...map,calibration_status:"approximate"})).toBeNull();
 expect(childOverviewTarget({...map,parent_map_id:null})).toBeNull();
});
