import {describe,it,expect} from "vitest";
import {checkedTerrainPoint,reconcileTerrainRead} from "@/lib/ek/terrain-reading";
describe("grid checked terrain vision",()=>{
 it("retains consistent vertices and refuses contradictory grid references",()=>{const g={cols:10,rows:5};expect(checkedTerrainPoint(g,{x:.15,y:.3,cell:"B2"})).toEqual([.15,.3]);expect(checkedTerrainPoint(g,{x:.85,y:.3,cell:"B2"})).toBeNull();expect(checkedTerrainPoint(g,{x:.15,y:.3,cell:"Z99"})).toBeNull();});
 it("rejects an entire inconsistent range without joining unrelated mountains",()=>{const p={x:.15,y:.3,cell:"B2"},r=reconcileTerrainRead({lowlandM:100,peaks:[{...p,m:1000,r:.03,name:""}],ridges:[{m:2000,w:.02,pts:[p,{x:.85,y:.3,cell:"B2"}]}],plateaus:[],notes:"Estimated"}, {cols:10,rows:5});expect(r.model.peaks).toHaveLength(1);expect(r.model.ridges).toHaveLength(0);expect(r.rejected).toBe(1);});
});
