import {describe,it,expect} from "vitest";
import {potentialLakes,drainageModel,planTerrainRoute,settlementSites,seasonalClimate,type PlanningGrid} from "@/lib/ek/geography-planning";
function grid(w=7,h=7):PlanningGrid{const n=w*h;return {width:w,height:h,land:new Uint8Array(n).fill(1),heightM:Float32Array.from({length:n},(_,i)=>(h-Math.floor(i/w))*100),temperature:new Float32Array(n).fill(17),rain:new Float32Array(n).fill(900),latitudes:{version:1,north:45,south:35},spanKm:70,world:false};}
describe("Atlas geographical planning",()=>{
 it("conserves annual rainfall and reverses seasons by hemisphere",()=>{const a=Array.from({length:12},(_,i)=>seasonalClimate(15,1200,45,i));expect(a.reduce((s,v)=>s+v.rain,0)).toBeCloseTo(1200);expect(a[6].temp).toBeGreaterThan(a[0].temp);expect(seasonalClimate(15,1200,-45,6).temp).toBeLessThan(seasonalClimate(15,1200,-45,0).temp);});
 it("traces strict downhill catchments and identifies unresolved flat inland sinks",()=>{const g=grid();for(let i=42;i<49;i++)g.land[i]=0;const d=drainageModel(g);for(let i=0;i<d.downstream.length;i++)if(d.downstream[i]>=0)expect(g.heightM[d.downstream[i]]).toBeLessThan(g.heightM[i]);expect(d.basins).toBeGreaterThan(0);expect(d.coastal[35]).toBe(1);const flat=grid();flat.heightM.fill(100);expect(drainageModel(flat).closed).toBeGreaterThan(0);});
 it("routes around barriers and never crosses disconnected water or land",()=>{const g=grid();for(let y=0;y<g.height;y++)g.land[y*g.width+3]=0;expect(planTerrainRoute(g,[.15,.5],[.85,.5],"foot")).toBeNull();g.land[3]=1;const r=planTerrainRoute(g,[.15,.5],[.85,.5],"foot");expect(r).not.toBeNull();expect(r!.km).toBeGreaterThan(49);expect(r!.days).toBeGreaterThan(r!.km/30);expect(planTerrainRoute(g,[.15,.5],[.85,.5],"ship")).toBeNull();});
 it("rejects diagonal travel through blocked corners",()=>{const g=grid(3,3);g.land.fill(0);g.land[0]=g.land[4]=1;expect(planTerrainRoute(g,[.1,.1],[.5,.5],"foot")).toBeNull();});
 it("recognises a bounded depression without assuming a lake exists",()=>{const g=grid(5,5);g.heightM.fill(100);g.heightM[12]=10;g.heightM[13]=20;const d=drainageModel(g);expect(d.lakeCandidates[0]?.maxDepth).toBe(90);expect(d.lakeCandidates[0]?.cells).toBe(2);expect(g.heightM[12]).toBe(10);});
 it("ranks only land sites, with ports near detected water",()=>{const g=grid();for(let i=42;i<49;i++)g.land[i]=0;const d=drainageModel(g),sites=settlementSites(g,d,"port");expect(sites.length).toBeGreaterThan(0);expect(sites.every(s=>g.land[s.index]&&d.coastal[s.index])).toBe(true);});
});

it("routes flat terrain to water only when requested without loops or uphill flow",()=>{
 const g=grid(12,12);g.world=true;g.heightM.fill(100);g.rain.fill(1500);
 for(let i=132;i<144;i++)g.land[i]=0;
 const strict=drainageModel(g),routed=drainageModel(g,{routeFlats:true});
 expect(strict.closed).toBeGreaterThan(0);expect(routed.closed).toBe(0);
 for(let i=0;i<g.land.length;i++){
  if(!g.land[i])continue;
  let j=i,steps=0;
  while(routed.downstream[j]>=0){
   const next=routed.downstream[j];expect(g.heightM[next]).toBeLessThanOrEqual(g.heightM[j]);j=next;expect(++steps).toBeLessThan(g.land.length);
  }
  expect(routed.coastal[j]).toBe(1);
 }
 expect(routed.streams.length).toBeGreaterThan(0);
 expect(routed.streams.some(s=>{const p=s.pts.at(-1)!;return !g.land[Math.floor(p[1]*g.height)*g.width+Math.floor(p[0]*g.width)];})).toBe(true);
});
it("keeps a genuinely enclosed depression unresolved instead of routing uphill",()=>{
 const g=grid(7,7);g.heightM.fill(100);g.heightM[24]=0;
 for(let i=42;i<49;i++)g.land[i]=0;
 const before=Array.from(g.heightM),r=drainageModel(g,{routeFlats:true});
 expect(r.downstream[24]).toBe(-1);expect(r.closed).toBeGreaterThan(0);
 expect(Array.from(g.heightM)).toEqual(before);
});
