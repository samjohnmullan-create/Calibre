// @vitest-environment node
import {describe,it,expect} from "vitest";
import {imageSize} from "image-size";
import {atlasGeographyPng,atlasGeographyRaster} from "@/lib/ek/ai/atlas-geography-png.server";
import {makeWorldPlan,type WorldPlanDraft} from "@/lib/ek/world-plan";
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[{name:"River",pts:[{x:.35,y:.35},{x:.35,y:.8}]}],lakes:[{name:"Lake",pts:[{x:.45,y:.45},{x:.55,y:.45},{x:.55,y:.55},{x:.45,y:.55}]}],biomes:[],notes:""};
const plan=makeWorldPlan({...draft,landmasses:[[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}]]},{north:90,south:-90},40000);
describe("server geography guide",()=>{
 it("renders a valid reproducible PNG with the globe aspect",()=>{
  const a=atlasGeographyPng(plan,2,true),b=atlasGeographyPng(plan,2,true);
  expect(imageSize(a)).toMatchObject({width:1024,height:512,type:"png"});expect(a.equals(b)).toBe(true);
 });
 it("includes rivers, lakes and coastlines in base pixels, not overlays",()=>{
  const {width,height,rgba}=atlasGeographyRaster(plan,2,true);
  const at=(x:number,y:number)=>Array.from(rgba.subarray((Math.floor(y*height)*width+Math.floor(x*width))*4,(Math.floor(y*height)*width+Math.floor(x*width))*4+4));
  const water=[47,94,137,255];expect(at(.05,.05)).toEqual(water);expect(at(.5,.5)).toEqual(water);expect(at(.35,.6)).toEqual(water);expect(at(.7,.65)).not.toEqual(water);
 });
});
