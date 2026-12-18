import {afterEach,expect,it,vi} from "vitest";
import {captureDetailOverview} from "@/lib/ek/atlas-render-context-client";
import {ATLAS_CONTEXT_LIMIT} from "@/lib/ek/atlas-map-transport";
const f=vi.hoisted(()=>({load:vi.fn(async()=>({naturalWidth:4000,naturalHeight:3000}))}));
vi.mock("@/lib/ek/ai/map-gen-client",()=>({loadImage:f.load}));
afterEach(()=>vi.restoreAllMocks());
it("makes a small, separate overview and marks precisely where the output belongs",async()=>{
 const drawImage=vi.fn(),strokeRect=vi.fn();
 vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue({drawImage,strokeRect} as never);
 vi.spyOn(HTMLCanvasElement.prototype,"toBlob").mockImplementation(function(this:HTMLCanvasElement,callback:BlobCallback,type?:string){
  expect(this.width).toBe(768);expect(this.height).toBe(576);
  callback(new Blob([new Uint8Array(512)],{type}));
 });
 const result=await captureDetailOverview("parent-artwork",{x0:.4,y0:.3,x1:.6,y1:.5});
 expect(result?.file.type).toBe("image/jpeg");expect(result?.file.size).toBeLessThan(ATLAS_CONTEXT_LIMIT);
 expect(result?.preview).toMatch(/^data:image\/jpeg;base64,/);
 const args=drawImage.mock.calls[0];
 expect(args[1]).toBeCloseTo(1120);expect(args[2]).toBeCloseTo(540);
 expect(args[3]).toBeCloseTo(1760);expect(args[4]).toBeCloseTo(1320);
 expect(args.slice(5)).toEqual([0,0,768,576]);
 const rect=strokeRect.mock.calls.at(-1)!;
 expect(rect[0]).toBeCloseTo(768*.6/2.2);expect(rect[1]).toBeCloseTo(576*.6/2.2);
 expect(rect[2]).toBeCloseTo(768/2.2);expect(rect[3]).toBeCloseTo(576/2.2);
});
