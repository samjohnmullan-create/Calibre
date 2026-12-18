import {it,expect} from "vitest";
import {zonePixelChange} from "@/lib/ek/atlas-zone-artwork";
it("detects no material change inside the selected zone, ignoring changes outside",()=>{
 const before=new Uint8ClampedArray(64*4).fill(100),after=new Uint8ClampedArray(before),mask=new Uint8ClampedArray(before.length);
 for(let i=0;i<32;i++)mask[i*4+3]=255;
 for(let i=32*4;i<after.length;i++)after[i]=230;
 expect(zonePixelChange(before,after,mask)).toBe(0);
 for(let i=0;i<16*4;i++)after[i]=220;
 expect(zonePixelChange(before,after,mask)).toBe(50);
 expect(zonePixelChange(before,after,new Uint8ClampedArray(before.length))).toBeNull();
});
