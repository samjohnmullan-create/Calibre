// @vitest-environment node
import {describe,it,expect} from "vitest";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import type {Pt} from "@/lib/ek/geometry";
import type {SiteEntry} from "@/lib/ek/atlas-named-sites";
import {namedGeographyExportSchema} from "@/lib/ek/atlas-named-geography-schema";
import {namedWaterTargets,waterCandidates,proposeNamedWater,waterGeometryKey,refreshNamedWater,reviseNamedWater,namedWaterChanges,validateNamedWaterLore,applyReviewedWaterNames,namedLakeTerrainContext} from "@/lib/ek/atlas-named-water";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),land=uid(3),region=uid(4),lake=uid(5),river=uid(6),other=uid(7);
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const main=box(.1,.2,.4,.6),foreign=box(.65,.2,.25,.6);
const named=namedGeographyExportSchema.parse({realmId:realm,worldEntryId:world,continents:[{entryId:land,anchor:0,name:"Mainland",geometry:main},{entryId:other,anchor:1,name:"Island",geometry:foreign}],areas:[{entryId:region,parentEntryId:land,name:"River Country",layer:"hydrology",kind:"land",geometry:box(.12,.25,.35,.5),note:"Reviewed"}]});
const e=(id:string,type:string,name:string,extra:Partial<SiteEntry>={}):SiteEntry=>({id,type,name,realm_id:realm,summary:"",is_secret:false,properties:[],...extra});
const water=(id:string,name:string,kind:string,extra:Partial<SiteEntry>={})=>e(id,"landmark",name,{properties:[{key:"Feature type",value:kind}],...extra});
const entries=[e(world,"world","World"),e(land,"continent","Mainland"),e(other,"continent","Island"),e(region,"region","River Country"),water(lake,"Mirror Lake","Lake"),water(river,"Great River","River")];
const link=(source_id:string,target_id:string)=>({source_id,target_id,rel_type:"located_within",valid_from:null,valid_to:null});
const links=[link(land,world),link(other,world),link(region,land),link(lake,region),link(river,region)];
const bodies=new Map([[land,"Frame: 4,000 km west–east by 2,800 km north–south; origin at the north-west corner, X east, Y south."],[lake,"Old X3000–3600 Y2000–2500.\nCurrent map canon v1.1 (supersedes any earlier coordinate ranges): X1000–1500 Y900–1400"],[river,"Old Source X3300 Y2200.\nCurrent map canon v1.1 (supersedes any earlier coordinate ranges): Source X2000 Y700 in the uplands."]]);
const plan:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:[main,foreign],lakes:[{name:"Proposed lake 1",pts:box(.212,.405,.021,.055)},{name:"Proposed lake 2",pts:box(.40,.62,.025,.04)},{name:"Mirror Lake",pts:box(.72,.4,.03,.04)}],rivers:[{name:"Proposed river 1",pts:[[.30,.35],[.36,.42],[.40,.55],[.48,.63],[.51,.65]]},{name:"Proposed river 2",pts:[[.42,.6],[.47,.66],[.51,.70]]}]};
describe("named water identity proposals",()=>{
 it("uses current authored local references and retains the exact approved shapes",()=>{
  const targets=namedWaterTargets(entries,links,named,bodies),before=JSON.stringify(plan);
  const result=proposeNamedWater(plan,targets);
  const l=result.find(x=>x.entryId===lake)!,r=result.find(x=>x.entryId===river)!;
  expect(l.index).toBe(0);expect(r.index).toBe(0);
  expect(l.geometryKey).toBe(waterGeometryKey("lake",plan.lakes[0].pts));
  expect(r.geometryKey).toBe(waterGeometryKey("river",plan.rivers[0].pts));
  expect(l.candidates.map(x=>x.index)).not.toContain(2);
  expect(JSON.stringify(plan)).toBe(before);
 });
 it("never automatically assigns two identities to one accepted lake",()=>{
  const duplicate=water(uid(9),"Another Lake","Lake");
  const targets=namedWaterTargets([...entries,duplicate],[...links,link(duplicate.id,region)],named,new Map([...bodies,[duplicate.id,bodies.get(lake)!]]));
  const result=proposeNamedWater(plan,targets);
  expect(result.find(x=>x.entryId===lake)?.index).toBeNull();
  expect(result.find(x=>x.entryId===duplicate.id)?.reason).toMatch(/Several named waters/);
 });
 it("keeps weak parent-only matches and named lake groups unresolved",()=>{
  const group=water(uid(10),"Black Lakes","Lake",{summary:"The Black Lakes. A group of basins."});
  const targets=namedWaterTargets([...entries,group],[...links,link(group.id,region)],named,new Map([[land,bodies.get(land)!]]));
  expect(proposeNamedWater(plan,targets).find(x=>x.entryId===lake)?.index).toBeNull();
  expect(targets.find(x=>x.entry.id===group.id)?.multipart).toBe(true);
  expect(proposeNamedWater(plan,targets).find(x=>x.entryId===group.id)?.reason).toMatch(/Lake group/);
 });
 it("excludes secret records and rejects invalid local coordinates",()=>{
  const hidden=water(uid(11),"Hidden Lake","Lake",{is_secret:true});
  const invalid=new Map(bodies);invalid.set(river,"Current local anchor: Source X5000 Y900");
  const targets=namedWaterTargets([...entries,hidden],[...links,link(hidden.id,region)],named,invalid);
  expect(targets.map(t=>t.entry.id)).not.toContain(hidden.id);
  expect(waterCandidates(targets.find(t=>t.entry.id===river)!,plan)).toEqual([]);
 });
});

describe("named water review and import",()=>{
 it("keeps compatible reviewed identities when new lore claims the same lake, and detects stale catalogues",()=>{
  const targets=namedWaterTargets(entries,links,named,bodies);
  const saved={...refreshNamedWater(plan,realm,targets),approved:true};
  const extra=water(uid(20),"Another Name","Lake");
  const changed=namedWaterTargets([...entries,extra],[...links,link(extra.id,region)],named,new Map([...bodies,[extra.id,bodies.get(lake)!]]));
  expect(namedWaterChanges(saved,changed,plan).added.map(i=>i.entryId)).toEqual([extra.id]);
  expect(()=>validateNamedWaterLore(saved,realm,plan,changed)).toThrow(/catalogue changed/);
  const refreshed=refreshNamedWater(plan,realm,changed,saved);
  expect(refreshed.items.find(i=>i.entryId===lake)?.shapes).toEqual(saved.items.find(i=>i.entryId===lake)?.shapes);
  expect(refreshed.items.find(i=>i.entryId===extra.id)?.shapes).toEqual([]);
  expect(()=>reviseNamedWater(refreshed,changed,plan,extra.id,[0])).toThrow(/already has another identity/);
 });
 it("preserves geometry-key identity when arrays are reordered and refuses stale shape indices",()=>{
  const targets=namedWaterTargets(entries,links,named,bodies),saved={...refreshNamedWater(plan,realm,targets),approved:true};
  const reordered={...plan,lakes:[plan.lakes[1],plan.lakes[0],plan.lakes[2]]};
  expect(()=>validateNamedWaterLore(saved,realm,reordered,targets)).toThrow(/physical water shape changed/);
  const refreshed=refreshNamedWater(reordered,realm,targets,saved);
  expect(refreshed.items.find(i=>i.entryId===lake)?.shapes).toEqual([{index:1,key:waterGeometryKey("lake",plan.lakes[0].pts)}]);
  const approved={...refreshed,approved:true};
  expect(validateNamedWaterLore(approved,realm,reordered,targets)).toBeTruthy();
  const before=JSON.stringify(reordered),namedPlan=applyReviewedWaterNames(reordered,approved);
  expect(namedPlan.lakes[1].name).toBe("Mirror Lake");
  expect(namedPlan.rivers[0].name).toBe("Great River");
  expect(namedPlan.lakes.map(l=>l.pts)).toEqual(reordered.lakes.map(l=>l.pts));
  expect(namedPlan.rivers.map(r=>r.pts)).toEqual(reordered.rivers.map(r=>r.pts));
  expect(namedPlan.elevation).toEqual(reordered.elevation);
  expect(JSON.stringify(reordered)).toBe(before);
 });
 it("requires explicit multipart review and keeps all accepted lake polygons separate",()=>{
  const group=water(uid(21),"Black Lakes","Lake",{summary:"The Black Lakes. A group of basins."});
  const es=[...entries.filter(e=>e.id!==lake),group],ls=[...links.filter(e=>e.source_id!==lake),link(group.id,region)];
  const targets=namedWaterTargets(es,ls,named,new Map([[land,bodies.get(land)!],[river,bodies.get(river)!]]));
  const open=refreshNamedWater(plan,realm,targets);
  expect(open.items.find(i=>i.entryId===group.id)?.shapes).toEqual([]);
  expect(()=>reviseNamedWater(open,targets,plan,group.id,[0])).toThrow(/at least two/);
  expect(()=>reviseNamedWater(open,targets,plan,group.id,[0,2])).toThrow(/outside the compatible/);
  const reviewed=reviseNamedWater(open,targets,plan,group.id,[0,1]);
  const renamed=applyReviewedWaterNames(plan,{...reviewed,approved:true});
  expect(renamed.lakes.slice(0,2).map(l=>l.name)).toEqual(["Black Lakes","Black Lakes"]);
  expect(renamed.lakes.map(l=>l.pts)).toEqual(plan.lakes.map(l=>l.pts));
 });
 it("supplies current fitted lake locators to the image pass without requesting invented terrain",()=>{
  const targets=namedWaterTargets(entries,links,named,bodies),context=namedLakeTerrainContext(targets);
  expect(context).toContain("Mirror Lake");
  expect(context).toContain("authored lake envelope");
  expect(context).toContain("inner 2:1 map");
  expect(context).toContain("no new land");
  expect(context).not.toContain("Great River");
 });
});

it("does not match a river whose inland vertices hide a narrow open-water crossing",()=>{
 const shapes=[box(.1,.2,.22,.6),box(.321,.2,.179,.6)];
 const target={...namedWaterTargets(entries,links,named,bodies).find(t=>t.entry.id===river)!,rings:shapes,anchor:null,extent:null,parents:[],aliases:["great river"]};
 const split={...plan,landmasses:[...shapes,foreign],rivers:[{name:"Great River",pts:[[.29,.35],[.34,.4],[.40,.5]] as Pt[]}]};
 expect(waterCandidates(target,split)).toEqual([]);
});
