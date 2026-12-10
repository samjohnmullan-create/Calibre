import {describe,it,expect} from "vitest";
import {clipDetailGeometry,localGeography,detailCoastAgreement,cropDetailPhysical} from "@/lib/ek/atlas-detail-context";
import {rectToAffine,type Pt} from "@/lib/ek/geometry";
import {makeWorldPlan} from "@/lib/ek/world-plan";
const rect={x0:.25,y0:.25,x1:.75,y1:.75},tf=rectToAffine(rect);
describe("registered detail map geometry",()=>{
 it("retains crossing lines without interior vertices and clips both ends",()=>{expect(clipDetailGeometry([[0,.5],[1,.5]],"line",tf)).toEqual([[[0,.5],[1,.5]]]);});
 it("clips a surrounding polygon rather than losing it",()=>{const ring:Pt[]=[[0,0],[1,0],[1,1],[0,1]];const result=clipDetailGeometry(ring,"area",tf);expect(result).toHaveLength(1);expect(new Set(result[0].map(p=>p.join(",")))).toEqual(new Set(["0,0","1,0","1,1","0,1"]));});
 it("does not clamp an outside marker into the crop",()=>{expect(clipDetailGeometry([[.1,.1]],"marker",tf)).toEqual([]);});
 it("crops accepted coastlines, rivers and inherited latitude",()=>{const plan=makeWorldPlan({lowlandM:50,peaks:[],ridges:[],plateaus:[],rivers:[{name:"River",pts:[{x:0,y:.5},{x:1,y:.5}]}],lakes:[],biomes:[],notes:"",landmasses:[[{x:.1,y:.1},{x:.6,y:.1},{x:.6,y:.9},{x:.1,y:.9}]]},{north:90,south:-90},40000);const p={plan,water:plan,elevation:plan.elevation,latitudes:plan.latitudes,spanKm:40000,aspect:2,world:true};const child=cropDetailPhysical(p,rect).plan;expect(child?.rivers[0].pts).toEqual([[0,.5],[1,.5]]);expect(child?.latitudes.north).toBe(45);expect(child?.latitudes.south).toBe(-45);expect(child?.landmasses?.length).toBe(1);expect(localGeography([.59995,.5],p).setting).toBe("coastal");expect(localGeography([.8,.5],p).setting).toBe("offshore");});
 it("reports balanced land/water match and withholds inconclusive comparisons",()=>{expect(detailCoastAgreement(new Uint8Array([1,1,0,0]),new Uint8Array([1,0,0,0]))).toBe(75);expect(detailCoastAgreement(new Uint8Array([1,1]),new Uint8Array([1,1]))).toBeNull();});
});
