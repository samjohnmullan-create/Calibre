import {it,expect} from "vitest";
import {visibleTileBounds} from "@/lib/ek/atlas-visible-tiles";
it("covers the visible region with buffered native tiles at fractional zoom",()=>{
 const v={x:-2112.5,y:-1120.2,k:1.3};
 const b=visibleTileBounds(4096,2048,v,600,350)!;
 expect(b.left%512).toBe(0);expect(b.left).toBeLessThan(-v.x/v.k);
 expect(b.left+b.width).toBeGreaterThan((600-v.x)/v.k);
 expect(b.top+b.height).toBeGreaterThan((350-v.y)/v.k);
});
it("clamps to the real bottom right even for non-tile-sized images",()=>{
 const b=visibleTileBounds(3840,1920,{x:-7100,y:-3500,k:2},600,400)!;
 expect(b.left+b.width).toBe(3840);expect(b.top+b.height).toBe(1920);
});
it("uses the ordinary image for overview and invalid views",()=>{
 for(const k of [0,.1,NaN])expect(visibleTileBounds(4096,2048,{x:0,y:0,k},1000,700)).toBeNull();
});
