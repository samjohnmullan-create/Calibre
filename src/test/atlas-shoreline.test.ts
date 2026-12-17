import {describe,expect,it,vi} from "vitest";
import {sandyCoastStrips,applySandyCoast} from "@/lib/ek/atlas-shoreline";
import type {WorldMask,WorldMaskCoast} from "@/lib/ek/atlas-world-masks";
import type {Pt} from "@/lib/ek/geometry";

vi.mock("@/lib/ek/ai/map-gen-client",()=>({loadImage:vi.fn()}));
const continent:Pt[]=[[0,0],[.5,0],[.5,1],[0,1]];
const coast:WorldMaskCoast={landmasses:[continent],lakes:[]};
const sand:WorldMask={
 id:"beach",geometry:[[.5,.2],[.5,.8]],name:"Beach",loreId:null,sort:1,layerId:null,
 meta:{type:"coastal-sand",version:1,mode:"brush",strength:100,width:.2,feather:35},
};
const whole:WorldMask={...sand,geometry:[[0,0],[1,0],[1,1],[0,1]],meta:{...sand.meta,mode:"area"}};
function render(masks:WorldMask[],geography=coast,options:Parameters<typeof sandyCoastStrips>[4]={},w=512,h=256){
 const pixels=new Uint8ClampedArray(w*h*4);
 const count=sandyCoastStrips(w,h,masks,geography,options,({top,rgba})=>pixels.set(rgba,top*w*4));
 const at=(x:number,y:number)=>Array.from(pixels.slice((y*w+x)*4,(y*w+x+1)*4));
 return {at,count,alpha:(x:number,y:number)=>at(x,y)[3]};
}
describe("painted sandy shoreline",()=>{
 it("tints the dry side of only the selected shore, including across strip boundaries",()=>{
  const {at,alpha}=render([sand]);
  for(const y of [100,127,128,150]){
   const [r,g,b,a]=at(255,y);
   expect(r).toBeGreaterThan(g);
   expect(g).toBeGreaterThan(b);
   expect(a).toBeGreaterThan(200);
   expect(alpha(256,y)).toBe(0);
   expect(alpha(249,y)).toBe(0);
   expect(alpha(255,y)).toBeGreaterThanOrEqual(alpha(254,y));
  }
  expect(alpha(255,1)).toBe(0);
  expect(render([whole],coast,{},512,129).alpha(255,128)).toBeGreaterThan(0);
 });
 it("protects rivers, inland lakes, neighbouring terrain and unpainted sea",()=>{
  const lake:Pt[]=[[.45,.1],[.5,.1],[.5,.2],[.45,.2]];
  const geo={...coast,lakes:[{name:"Lake",pts:lake}],rivers:[{name:"River",width:.05,pts:[[.3,.5],[.5,.5]] as Pt[]}]};
  const {alpha}=render([whole],geo);
  expect(alpha(255,38)).toBe(0);
  expect(alpha(255,127)).toBe(0);
  expect(alpha(255,200)).toBeGreaterThan(0);
  const lakeOnly={...coast,landmasses:[whole.geometry],lakes:geo.lakes};
  expect(render([whole],lakeOnly).count).toBe(0);
  const selection:Pt[]=[[0,.6],[.5,.6],[.5,1],[0,1]];
  const selected=render([whole],coast,{selection});
  expect(selected.alpha(255,90)).toBe(0);
  expect(selected.alpha(255,200)).toBeGreaterThan(0);
 });
 it("honours last water paint and strength, without extending paint inland",()=>{
  const delta:WorldMask={...sand,id:"delta",sort:2,meta:{...sand.meta,type:"delta"}};
  expect(render([delta,sand]).count).toBe(0);
  expect(render([delta,{...sand,sort:3}]).count).toBeGreaterThan(0);
  const weak=render([{...sand,meta:{...sand.meta,strength:25}}]);
  // Round once at the final 8-bit alpha, as the canvas does.
  expect(weak.alpha(255,128)).toBe(Math.round(255*.95*.25));
  expect(render([{...sand,geometry:[[.25,.2],[.25,.8]]}]).count).toBe(0);
 });
 it("ignores an artificial frame edge and a wide pen just outside a registered crop",()=>{
  const crop={x0:.25,y0:.25,x1:.75,y1:.75};
  expect(render([whole],coast,{crop:{...crop,x1:.49}}).count).toBe(0);
  expect(render([{...sand,geometry:[[.45,.24],[.6,.24]]}],coast,{crop}).count).toBe(0);
  const {alpha}=render([whole],coast,{crop});
  expect(alpha(255,0)).toBeGreaterThan(0);
  expect(alpha(0,0)).toBe(0);
  expect(alpha(511,255)).toBe(0);
 });
 it("keeps a thin saved brush that crosses the physical coast at native resolution",()=>{
  const x=.5+.3/1024;
  const thin:WorldMask={...sand,geometry:[[x,.1],[x,.8]],meta:{...sand.meta,width:.002}};
  const native=render([thin],coast,{spanKm:40000},3840,1920);
  expect(native.alpha(1919,950)).toBeGreaterThan(200);
  expect(native.alpha(1920,950)).toBe(0);
 });
 it("passes the original image through when there are no sand masks",async()=>{
  expect(await applySandyCoast("unchanged",[],coast)).toBe("unchanged");
 });
});

describe("satellite shoreline at the output scale",()=>{
 it("keeps a 3% world repaint narrow and still allows a physical beach at local scale",()=>{
  const crop={x0:.485,x1:.515,y0:.485,y1:.515};
  const region=render([whole],coast,{satellite:true,crop,spanKm:40000,destinationWidth:3840},1024,512);
  expect(region.alpha(511,256)).toBeGreaterThan(50);
  for(let y=0;y<512;y++){
   expect(region.alpha(505,y)).toBe(0);
   expect(region.alpha(512,y)).toBe(0);
  }
  const local=render([whole],coast,{satellite:true,spanKm:2},1024,512);
  expect(local.alpha(505,256)).toBeGreaterThan(0);
 });

 it("softens old connected sand without sampling across a stencil, recolouring rivers or erasing deserts",()=>{
  const w=300,h=256;
  const source=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const yellow=x>=129&&x<150||x>99&&x<112;
   source.set(yellow?[246,220,164,255]:[75,102,55,255],4*(x+y*w));
  }
  const ctx={getImageData:(_x:number,y:number,_w:number,rows:number)=>({
   data:source.slice(4*y*w,4*(y+rows)*w),
  })} as unknown as CanvasRenderingContext2D;
  const desert:WorldMask={...whole,id:"desert",meta:{...whole.meta,type:"desert"},
    geometry:[[0,.7],[1,.7],[1,.8],[0,.8]]};
  const selection:Pt[]=[[0,.05],[1,.05],[1,.9],[0,.9]];
  const geo={...coast,rivers:[{name:"River",width:.04,pts:[[.15,.25],[.6,.25]] as Pt[]}]};
  const overlay=new Uint8ClampedArray(source.length);
  sandyCoastStrips(w,h,[whole,desert],geo,{satellite:true,selection,spanKm:1000},
    ({top,rgba})=>overlay.set(rgba,top*w*4),ctx);
  const pixel=(x:number,y:number)=>Array.from(overlay.slice((y*w+x)*4,(y*w+x+1)*4));
  for(const row of [126,127,128,129]){
    const tone=pixel(136,row);
    expect(tone[3]).toBeGreaterThan(165);
    expect(tone[0]).toBeLessThan(151);
    expect(pixel(150,row)[3]).toBe(0);
    expect(pixel(106,row)[3]).toBe(0);
  }
  for(const row of [0,64,194,250])expect(pixel(136,row)[3]).toBe(0);
 });
});
