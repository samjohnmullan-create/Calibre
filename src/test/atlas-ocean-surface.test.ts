// @vitest-environment node
import {it,expect} from "vitest";
import {offshoreDistance,oceanProfile,oceanPaint,oceanSurface,shoreTransition,SHORE_SAMPLE_HALO,type OceanView} from "@/lib/ek/atlas-ocean-surface";
import type {WorldMask} from "@/lib/ek/atlas-world-masks";
import type {Pt} from "@/lib/ek/geometry";

const ring:Pt[]=[[0,0],[.5,0],[.5,1],[0,1]];
const pixels=(w:number,h:number)=>new Uint8ClampedArray(w*h*4).fill(255);
const world={scale:"world",spanKm:40000};
const local={scale:"district",spanKm:1};
const regional={scale:"region",spanKm:140};

it("selects detail from real ground sampling and the destination layer",()=>{
  expect(oceanProfile(world,4096).surf).toBe(false);
  expect(oceanProfile({...world,spanKm:2},4096).surf).toBe(false);
  expect(oceanProfile({...local,spanKm:6},1024).surf).toBe(false);
  expect(oceanProfile({...local,spanKm:6},2048).surf).toBe(true);
  expect(oceanProfile({...local,repaintWidth:100},4096).surf).toBe(false);
  expect(oceanProfile({scale:"continent"},4096).span).toBe(4000);
});

it("matches Euclidean distance to registered land including the globe seam and the final short strip",()=>{
  const w=40,h=129;
  const island:Pt[]=[[.125,0],[.15,0],[.15,1/h],[.125,1/h]];
  for(const wrap of [true,false]){
    const field=offshoreDistance(w,h,[island],wrap);
    for(const y of [0,1,25,127,128])for(const x of [0,1,3,5,17,31,39]){
      const dx=Math.abs(5-x);
      expect(field[y*w+x]).toBe(Math.round(8*Math.hypot(wrap?Math.min(dx,w-dx):dx,y)));
    }
  }
});

function render(view:OceanView,land=[ring],w=320,h=160){
  const data=pixels(w,h);
  const count=oceanSurface(w,h,land,view)(data,0);
  const rgb=(x:number,y:number)=>Array.from(data.subarray((y*w+x)*4,(y*w+x)*4+3));
  return {count,data,rgb};
}

it("has no synthetic shore inside a full-land crop or along a protected inland lake",()=>{
  const land:Pt[]=[[-4,-4],[4,-4],[4,4],[-4,4]];
  expect(render(local,[land]).count).toBe(0);
  // Lakes are already restored from the source. Only the continental exterior is shaded.
  const {rgb,count}=render(regional);
  expect(count).toBe(160*160);
  expect(rgb(159,80)).toEqual([255,255,255]);
  expect(rgb(20,80)).toEqual([255,255,255]);
  expect(rgb(161,80)[1]).toBeGreaterThan(rgb(319,80)[1]);
});

it("produces consistent strips and retains fully transparent source pixels",()=>{
  const {data}=render(local);
  const tiled=pixels(320,160);
  const shade=oceanSurface(320,160,[ring],local);
  shade(tiled.subarray(0,320*97*4),0);
  shade(tiled.subarray(320*97*4),97);
  expect(tiled.every((v,i)=>v===data[i])).toBe(true);
  const empty=new Uint8ClampedArray(320*20*4);
  expect(shade(empty,5)).toBe(0);
});

it("keeps waves off wide layers and only mixes sediment at an actual sea crossing",()=>{
  const {rgb}=render(regional);
  const plume=render({...regional,rivers:[{pts:[[.2,.5],[.51,.5]]}]});
  const inland=render({...regional,rivers:[{pts:[[.2,.5],[.4,.5]]}]});
  expect(plume.rgb(161,80)[0]).toBeGreaterThan(rgb(161,80)[0]);
  expect(inland.rgb(161,80)).toEqual(rgb(161,80));
  expect(plume.rgb(161,10)).toEqual(rgb(161,10));
  const close=render(local);
  let foam=0;
  for(let y=0;y<160;y++)for(let x=160;x<235;x++){
    if(rgb(x,y)[0]>170)throw Error("Foam on a regional map");
    if(close.rgb(x,y)[0]>170)foam++;
  }
  expect(foam).toBeGreaterThan(10);
});

it("keeps orbital open water seamless at the meridian and uniform at both poles",()=>{
  const {rgb}=render(world,[[[.01,.3],[.25,.3],[.25,.7],[.01,.7]]]);
  for(let y=0;y<160;y++)expect(rgb(0,y)).toEqual(rgb(319,y));
  for(const y of [0,159])expect(rgb(11,y)).toEqual(rgb(301,y));
});

it("preserves registered floating ice, including within a polar crop",()=>{
  const polarSettings={north:"ice",south:"ocean"} as const;
  const planet=render({...world,polarSettings});
  expect(planet.rgb(248,1)).toEqual([255,255,255]);
  expect(planet.rgb(248,158)).toEqual([7,33,68]);
  const crop={x0:.51,y0:0,x1:.69,y1:.03};
  expect(render({...regional,crop,polarSettings}).count).toBe(0);
});

it("retains physical depth colour on a surveyed satellite layer",()=>{
  const base=render(world).rgb(178,81);
  const mixed=render({...world,bathymetry:"normal"}).rgb(178,81);
  expect(mixed[2]).toBeGreaterThan(base[2]);
  expect(255).toBeGreaterThan(mixed[2]);
});

const enchanted: WorldMask = {
  id:"glow", name:"Glowing water", sort:1, layerId:null, loreId:null,
  geometry:[[.2,.5],[.85,.5]],
  meta:{ type:"magical-sea", mode:"brush", version:1, width:.2, strength:82, feather:0 },
};

it("replaces the marine capsule with irregular soft edges while preserving strength and crop registration",()=>{
  const paint=oceanPaint(300,200,[enchanted])!;
  const soft=oceanPaint(300,200,[{...enchanted,meta:{...enchanted.meta,feather:100}}])!;
  const crop={x0:.25,y0:.25,x1:.75,y1:.75};
  const inset=oceanPaint(150,100,[enchanted],crop)!;
  const edge:number[]=[];
  for(let x=100;x<200;x++){
    expect(paint(x,100).magic).toBeCloseTo(.82);
    expect(paint(x,120).magic).toBe(0);
    expect(paint(x,119).magic).toBeLessThan(.1);
    const tint=paint(x,111).magic;
    expect(soft(x,111).magic).toBeLessThanOrEqual(tint);
    expect(inset(x-75,61).magic).toBeCloseTo(tint);
    edge.push(tint);
  }
  expect(Math.max(...edge)-Math.min(...edge)).toBeGreaterThan(.25);
  expect(oceanPaint(150,100,[{...enchanted,geometry:[[.2,.24],[.8,.24]]}],crop)).toBeNull();
});

it("keeps the existing sea visible under glowing currents and leaves land and unpainted water alone",()=>{
  const ordinary=render(regional);
  const sea=render({...regional,masks:[enchanted]});
  for(const x of [42,159,308]) expect(sea.rgb(x,80)).toEqual(ordinary.rgb(x,80));
  const colour=Array.from({length:70},(_,x)=>sea.rgb(190+x,80)[2]-ordinary.rgb(190+x,80)[2]);
  expect(Math.max(...colour)).toBeGreaterThan(15);
  expect(Math.max(...colour)-Math.min(...colour)).toBeGreaterThan(8);
  expect(Math.max(...colour)).toBeLessThan(70);
});

it("retains generated satellite sea only within the registered ocean and falls back for non-water pixels",()=>{
  const w=80,h=40,base=render(regional,[ring],w,h).data;
  const generated=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<generated.length;i+=4)generated.set([36,175,185,255],i);
  const shade=oceanSurface(w,h,[ring],{...regional,generatedWater:true});
  const data=pixels(w,h);
  shade(data,0,generated);
  const pixel=(a:Uint8ClampedArray,x:number,y:number)=>Array.from(a.slice((y*w+x)*4,(y*w+x)*4+4));
  expect(pixel(data,20,20)).toEqual(pixel(base,20,20));
  expect(pixel(data,41,20)[1]).toBeGreaterThan(pixel(base,41,20)[1]);
  expect(pixel(data,79,20)[1]).toBeGreaterThan(pixel(base,79,20)[1]);
  for(const bad of [[130,105,55,255],[35,115,40,255],[0,0,0,255],[40,175,185,0]]){
    const invalid=new Uint8ClampedArray(generated.length);
    for(let i=0;i<invalid.length;i+=4)invalid.set(bad,i);
    const repaired=pixels(w,h);
    shade(repaired,0,invalid);
    expect(repaired).toEqual(base);
  }
  const noOptIn=pixels(w,h);
  oceanSurface(w,h,[ring],regional)(noOptIn,0,generated);
  expect(noOptIn).toEqual(base);
});

it("retains surveyed depth, registered ice and polar continuity with generated water present",()=>{
  const w=80,h=40,land:Pt[][]=[[[.1,.3],[.25,.3],[.25,.7],[.1,.7]]];
  const generated=pixels(w,h);
  for(let i=0;i<generated.length;i+=4)generated.set([30,170,180,255],i);
  const view={...world,polarSettings:{north:"ice",south:"ocean"} as const};
  const data=pixels(w,h);
  oceanSurface(w,h,land,{...view,generatedWater:true})(data,0,generated);
  expect(Array.from(data.slice(4*50,4*51))).toEqual([255,255,255,255]);
  for(let y=0;y<h;y++)expect(data.slice(y*w*4,y*w*4+4)).toEqual(data.slice((y*w+w-1)*4,(y*w+w)*4));
  const surveyed=pixels(w,h);
  oceanSurface(w,h,land,{...view,bathymetry:"normal",generatedWater:true})(surveyed,0,generated);
  expect(surveyed).toEqual(render({...view,bathymetry:"normal"},land,w,h).data);
});

function shoreArt(w:number,h:number) {
  const data=pixels(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const land=x<w/2;
    data.set(land?(y<h/2?[204,174,126,255]:[69,87,55,255]):[12,91,151,255],(y*w+x)*4);
  }
  return data;
}

it("matches the adjacent shore material, preserving all dry terrain and distant sea in a free touch-up",()=>{
  const w=100,h=64,original=shoreArt(w,h),data=original.slice();
  const shade=oceanSurface(w,h,[ring],{...regional,generatedWater:true,shoreOnly:true});
  shade(data,0,original,{top:0,data:original});
  const rgb=(a:Uint8ClampedArray,x:number,y:number)=>Array.from(a.subarray((y*w+x)*4,(y*w+x)*4+4));
  expect(rgb(data,50,12)[0]).toBeGreaterThan(rgb(data,50,50)[0]+30);
  expect(rgb(data,50,12)).not.toEqual(rgb(original,49,12));
  expect(rgb(data,50,12)).not.toEqual(rgb(original,50,12));
  const hard=original.slice();
  shade(hard,0,original);
  const edgeJump=(a:Uint8ClampedArray,y:number)=>rgb(a,49,y).slice(0,3).reduce((sum,v,i)=>sum+Math.abs(v-rgb(a,50,y)[i]),0);
  expect(edgeJump(data,12)).toBeLessThan(edgeJump(hard,12));
  expect(edgeJump(data,50)).toBeLessThan(edgeJump(hard,50));
  for(let y=0;y<h;y++){
    expect(rgb(data,49,y)).toEqual(rgb(original,49,y));
    expect(rgb(data,70,y)).toEqual(rgb(original,70,y));
  }
  expect(shoreTransition(2)).toBeLessThan(shoreTransition(.003));
});

it("produces the same terrain-adaptive edge when split across raster strips",()=>{
  const w=100,h=64,original=shoreArt(w,h);
  const view={...regional,generatedWater:true,shoreOnly:true};
  const single=original.slice(),tiled=original.slice();
  const shade=oceanSurface(w,h,[ring],view);
  shade(single,0,original,{top:0,data:original});
  for(let top=0;top<h;top+=13){
    const bottom=Math.min(h,top+13),y0=Math.max(0,top-SHORE_SAMPLE_HALO),y1=Math.min(h,bottom+SHORE_SAMPLE_HALO);
    shade(tiled.subarray(top*w*4,bottom*w*4),top,original.subarray(top*w*4,bottom*w*4),{top:y0,data:original.subarray(y0*w*4,y1*w*4)});
  }
  expect(tiled).toEqual(single);
});

it("restrains dark painted blocks in generated orbital water without losing marine depth or changing land",()=>{
 const w=320,h=160,generated=pixels(w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)generated.set(x>=220&&x<270&&y>=60&&y<100?[8,28,55,255]:[38,115,150,255],(y*w+x)*4);
 const deep:WorldMask={...enchanted,id:"abyss",geometry:[[.68,.39],[.83,.39],[.83,.62],[.68,.62]],meta:{...enchanted.meta,type:"deep-ocean",mode:"area",strength:100,feather:30}};
 const plain=pixels(w,h),painted=pixels(w,h);
 oceanSurface(w,h,[ring],{...world,generatedWater:true})(plain,0,generated);
 oceanSurface(w,h,[ring],{...world,generatedWater:true,masks:[deep]})(painted,0,generated);
 const green=(img:Uint8ClampedArray,x:number,y:number)=>img[(y*w+x)*4+1];
 // The deep-water mask can still darken the ocean, but must not switch
 // an entire brush patch to a near-black categorical fill.
 expect(green(painted,243,80)).toBeLessThan(green(plain,243,80));
 expect(green(painted,243,80)).toBeGreaterThanOrEqual(green(plain,243,80)-15);
 expect(Math.abs(green(plain,215,80)-green(plain,243,80))).toBeLessThan(35);
 expect(green(painted,20,80)).toBe(255);
 expect(green(painted,305,80)).toBe(green(plain,305,80));
});


it("bridges a dark water strip inside a coarse coastline without a second artificial waterline",()=>{
  const w=120,h=80,original=shoreArt(w,h);
  // The more detailed artwork's sea extends a few pixels inland of the
  // registered parent polygon, leaving a dark blue band at the locked edge.
  for(let y=0;y<h;y++)for(let x=55;x<60;x++) original.set([12,32,65,255],(y*w+x)*4);
  const data=original.slice(),hard=original.slice();
  const view={...regional,generatedWater:true,shoreOnly:true};
  const shade=oceanSurface(w,h,[ring],view);
  shade(data,0,original,{top:0,data:original});
  shade(hard,0,original);
  const rgb=(a:Uint8ClampedArray,x:number,y:number)=>Array.from(a.subarray((y*w+x)*4,(y*w+x)*4+3));
  const jump=(a:Uint8ClampedArray,x:number,y:number)=>rgb(a,x-1,y).reduce((sum,v,i)=>sum+Math.abs(v-rgb(a,x,y)[i]),0);
  expect(jump(data,60,40)).toBeLessThan(jump(hard,60,40)*.5);
  expect(jump(data,66,40)).toBeLessThan(jump(hard,60,40));
  for(let y=0;y<h;y++){
    expect(data.slice(y*w*4,(y*w+60)*4)).toEqual(original.slice(y*w*4,(y*w+60)*4));
    expect(rgb(data,90,y)).toEqual(rgb(original,90,y));
    expect(data[(y*w+60)*4+3]).toBe(255);
  }
  const tiled=original.slice();
  for(let y=0;y<h;y+=17){
    const bottom=Math.min(y+17,h),top=Math.max(0,y-SHORE_SAMPLE_HALO),end=Math.min(h,bottom+SHORE_SAMPLE_HALO);
    shade(tiled.subarray(y*w*4,bottom*w*4),y,original.subarray(y*w*4,bottom*w*4),{top,data:original.subarray(top*w*4,end*w*4)});
  }
  expect(tiled).toEqual(data);
});
