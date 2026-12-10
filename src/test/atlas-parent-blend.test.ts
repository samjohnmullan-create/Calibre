import {describe,it,expect} from "vitest";
import {childEdgeAlpha,edgeToneCorrection} from "@/lib/ek/atlas-parent-blend";
describe("safe parent artwork preview",()=>{
 it("keeps the boundary fully transparent and the centre opaque",()=>{expect(childEdgeAlpha(0,.5)).toBe(0);expect(childEdgeAlpha(.5,.5)).toBe(1);expect(childEdgeAlpha(.06,.5)).toBeCloseTo(.5);});
 it("bounds tone changes and ignores clearly mismatched surface colours",()=>{const w=32,h=32,a=new Uint8ClampedArray(w*h*4),b=new Uint8ClampedArray(w*h*4);for(let i=0;i<a.length;i+=4){a.set([130,140,150,255],i);b.set([100,130,150,255],i);}expect(edgeToneCorrection(a,b,w,h)).toEqual([25,10,0]);a.fill(255);expect(edgeToneCorrection(a,b,w,h)).toEqual([0,0,0]);});
});
