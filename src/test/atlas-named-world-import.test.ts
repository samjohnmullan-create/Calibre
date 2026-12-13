// @vitest-environment node
import {describe,it,expect} from "vitest";
import type {Pt} from "@/lib/ek/geometry";
import type {SiteEntry} from "@/lib/ek/atlas-named-sites";
import type {LocationEdge} from "@/lib/ek/geographic-realm";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
import {namedGeographySchema} from "@/lib/ek/atlas-named-geography-schema";
import {materializeNamedGeography,namedCatalog} from "@/lib/ek/atlas-named-geography";
import {namedSiteTargets} from "@/lib/ek/atlas-named-sites";
import {namedSitesSchema} from "@/lib/ek/atlas-named-sites-schema";
import {namedRouteTargets,namedRouteLength} from "@/lib/ek/atlas-named-routes";
import {namedRoutesSchema} from "@/lib/ek/atlas-named-routes-schema";
import {namedWaterTargets,refreshNamedWater} from "@/lib/ek/atlas-named-water";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import type {InspectorInput} from "@/lib/ek/atlas-world-inspector";
import {compileNamedWorldImport,assertNamedWorldTarget,verifyNamedImportFeatures,repairNamedBiomeZones} from "@/lib/ek/atlas-named-world-import";
import {generationOverlaysSchema} from "@/lib/ek/atlas-overlay-proposals";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),otherWorld=uid(3),otherRealm=uid(4),main=uid(5),island=uid(6),north=uid(7),region=uid(8),state=uid(9),lake=uid(10),a=uid(11),b=uid(12),road=uid(13),forest=uid(14),species=uid(15),secret=uid(16);
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const rings=[box(.10,.18,.36,.56),box(.65,.24,.24,.40)],regionRing=box(.13,.23,.30,.44);
const coast=approvedCoastlinesSchema.parse({version:1,rings,poles:{north:"ice",south:"ocean"}});
const e=(id:string,type:string,name:string,properties:Record<string,string>={},extra:Partial<SiteEntry>={}):SiteEntry=>({id,type,name,realm_id:realm,summary:"",is_secret:false,properties:Object.entries(properties).map(([key,value])=>({key,value})),...extra});
const link=(source_id:string,target_id:string,rel_type="located_within"):LocationEdge=>({source_id,target_id,rel_type,valid_from:null,valid_to:null});
const entries=[e(world,"world","Annwn"),e(otherWorld,"world","Earth",{},{realm_id:otherRealm}),e(main,"continent","Mainland",{"Landmass size rank":"1"}),e(island,"continent","Island"),e(north,"continent","North Pole",{"Landmass type":"north pole"}),e(region,"region","Woodland",{"Atlas layer":"region"}),e(state,"kingdom","Crown",{"Atlas layer":"state"}),e(lake,"landmark","Lake",{"Feature type":"Lake"}),e(a,"settlement","Town A"),e(b,"settlement","Town B"),e(road,"road","Road",{"Route stop order":"Town A; Town B"}),e(forest,"biome","Named Forest"),e(species,"species","Forest species"),e(secret,"landmark","Hidden Record",{},{is_secret:true})];
const edges=[link(main,world),link(island,world),link(north,world),link(region,main),link(state,main),link(lake,region),link(a,region),link(b,region),link(road,main),link(forest,main),link(species,region,"inhabits"),link(road,a,"connects"),link(road,b,"connects"),link(secret,main)];
const area=(entryId:string,name:string,layer:"region"|"state")=>({entryId,name,parentEntryId:main,kind:"land" as const,layer,geometry:regionRing,note:"Reviewed"});
const g=namedGeographySchema.parse({worldEntryId:world,realmId:realm,assignments:[{entryId:main,anchor:0},{entryId:island,anchor:1}],continentsApproved:true,areas:[area(region,"Woodland","region"),area(state,"Crown","state")],issues:[],approved:true});
const named=materializeNamedGeography(g,coast,namedCatalog(entries,edges,world,coast))!;
const plan:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:rings,polarSettings:coast.poles,lakes:[{name:"Lake",pts:box(.27,.50,.025,.04)}]};
const bodies=new Map<string,string>();
const base:InspectorInput={worldId:world,coast,coastlineLocked:true,physical:null,physicalApproved:false};
function reviewed(){
 const ts=namedSiteTargets(entries,edges,named,bodies);
 const points=new Map<string,Pt>([[a,[.18,.32]],[b,[.32,.32]]]);
 const sites=namedSitesSchema.parse({realmId:realm,approved:true,items:ts.map(t=>({entryId:t.entry.id,name:t.entry.name,type:t.entry.type,continentId:t.continentId,environment:t.environment,basis:t.basis,point:points.get(t.entry.id)??null,method:points.has(t.entry.id)?"manual":"unresolved",reason:points.has(t.entry.id)?"Reviewed":"Physical water handled separately",from:null,to:null}))});
 const water={...refreshNamedWater(plan,realm,namedWaterTargets(entries,edges,named,bodies)),approved:true};
 const target=namedRouteTargets(entries,edges,named,sites).find(t=>t.entry.id===road)!;
 const geometry=target.stops.map(s=>s.point);
 const routes=namedRoutesSchema.parse({realmId:realm,approved:true,items:[{entryId:road,name:"Road",basis:target.basis,mode:"land",stopIds:target.stopIds,geometry,stopIndices:[0,1],km:namedRouteLength(geometry,plan.spanKm!),days:5,from:null,to:null,reason:"Reviewed route"}]});
 return {...base,geography:g,physical:plan,physicalApproved:true,sites,water,routes};
}

function transferPlan(){
 const input=reviewed();
 return {...plan,generationOverlays:{namedGeography:named,namedSites:input.sites,namedRoutes:input.routes,namedWater:input.water}} as WorldPlan;
}
describe("complete named world transfer",()=>{
 it("retains all exact coastlines, named water, sites, and route stop geometry through the feature manifest",()=>{
  const p=transferPlan();
  const extra=box(.52,.72,.015,.025);
  const withIsland={...p,landmasses:[...rings,extra]};
  const before=JSON.stringify(withIsland),manifest=compileNamedWorldImport(withIsland,entries,edges,bodies),fs=manifest.layers.flatMap(l=>l.features);
  expect(manifest.worldEntryId).toBe(world);expect(manifest.realmId).toBe(realm);
  expect(manifest.unassignedOutlines).toBe(1);expect(fs.find(f=>f.entryId===null)?.geometry).toEqual(extra);
  expect(fs.find(f=>f.entryId===a)?.geometry).toEqual([[.18,.32]]);
  expect(fs.filter(f=>f.entryId===lake)).toHaveLength(1);
  expect(fs.find(f=>f.entryId===lake)?.geometry).toEqual(plan.lakes[0].pts);
  const r=fs.find(f=>f.entryId===road)!;
  expect(r.geometry).toEqual([[.18,.32],[.32,.32]]);
  expect(r.style.route_stop_ids).toEqual([a,b]);expect(r.style.route_stop_indices).toEqual([0,1]);
  expect(manifest.omitted.map(e=>e.entryId)).toEqual([forest]);
  expect(manifest.linkedIdentities).toBe(8);expect(manifest.featureCount).toBe(9);
  expect(JSON.stringify(withIsland)).toBe(before);
 });
 it("refuses to detach or change the reviewed world, and detects live site catalogue changes",()=>{
  const p=transferPlan(),t={realmId:realm,worldEntryId:world,scale:"world",parentId:null,editing:false};
  expect(()=>assertNamedWorldTarget(p,t)).not.toThrow();
  expect(()=>assertNamedWorldTarget(p,{...t,worldEntryId:null})).toThrow(/exact reviewed world/);
  expect(()=>assertNamedWorldTarget(p,{...t,editing:true})).toThrow(/new top-level map/);
  expect(()=>assertNamedWorldTarget(p,{...t,realmId:otherRealm})).toThrow();
  const newTown=e(uid(99),"settlement","New Town");
  expect(()=>compileNamedWorldImport(p,[...entries,newTown],[...edges,link(newTown.id,island)],bodies)).toThrow(/catalogue changed/);
  expect(()=>compileNamedWorldImport(p,entries.map(x=>x.id===b?{...x,name:"Changed"}:x),edges,bodies)).toThrow(/identity, location, visibility or chronology changed/);
 });
 it("reports every omitted identity even when the user has not started a placement review",()=>{
  const p={...plan,generationOverlays:{namedGeography:named}};
  const result=compileNamedWorldImport(p,entries,edges,bodies);
  expect(new Set(result.omitted.map(e=>e.entryId))).toEqual(new Set([lake,a,b,road,forest]));
  expect(result.omitted.some(e=>[north,secret,otherWorld].includes(e.entryId))).toBe(false);
  expect(result.linkedIdentities).toBe(4);
 });
 it("imports accepted named biome zones as separate linked features, not anonymous climate colours",()=>{
  const p=transferPlan(),zone=box(.15,.38,.04,.06),biome={id:"lore:"+forest,entryId:forest,name:"Named Forest",kind:"temperate_forest",fantasy:false,color:"#73956b",look:"Reviewed forest appearance"};
  const accepted={...p,customBiomes:[biome],biomes:[{kind:biome.id,fantasy:false,pts:zone,reason:"Reviewed authored biome"},{kind:"grassland",fantasy:false,pts:box(.68,.28,.03,.05),reason:"Climate class"}]};
  const result=compileNamedWorldImport(accepted,entries,edges,bodies),f=result.layers.find(l=>l.name==="Lore named biomes")!;
  expect(f.features.map(f=>f.entryId)).toEqual([forest]);expect(f.features[0].geometry).toEqual(zone);
  expect(result.omitted).toHaveLength(0);
  expect(()=>compileNamedWorldImport({...accepted,biomes:[{...accepted.biomes[0],pts:box(.68,.28,.03,.05)}]},entries,edges,bodies)).toThrow(/parent continent/);
 });
 it("repairs a saved biome draft without relocating zones or changing other physical layers",()=>{
  const p=transferPlan(),biome={id:"lore:"+forest,entryId:forest,name:"Named Forest",kind:"temperate_forest",fantasy:false,color:"#73956b",look:"Reviewed forest appearance"};
  const zone=(pts:Pt[])=>({kind:biome.id,fantasy:false,pts,reason:"Reviewed authored biome"});
  const valid=zone(box(.15,.38,.04,.06)),partial=zone(box(.08,.30,.10,.06)),wrong=zone(box(.68,.28,.03,.05)),natural={kind:"grassland",fantasy:false,pts:box(.68,.28,.03,.05),reason:"Natural"};
  const saved={...p,customBiomes:[biome],biomes:[valid,partial,wrong,natural]},before=JSON.stringify(saved);
  const repaired=repairNamedBiomeZones(saved,named,entries,edges);
  expect(repaired.biomes).toHaveLength(3);
  expect(repaired.biomes[0]).toEqual(valid);expect(repaired.biomes[2]).toEqual(natural);
  expect(repaired.biomes[1].pts.every(pt=>pt[0]>=.10)).toBe(true);
  expect(repaired.biomeZoneReview?.adjusted).toEqual(["Named Forest"]);
  expect(repaired.biomeZoneReview?.omitted).toEqual([{kind:"Named Forest",reason:"outside-parent-continent"}]);
  expect(repaired.landmasses).toEqual(saved.landmasses);expect(repaired.lakes).toEqual(saved.lakes);expect(repaired.elevation).toEqual(saved.elevation);
  expect(JSON.stringify(saved)).toBe(before);
  expect(()=>compileNamedWorldImport(repaired,entries,edges,bodies)).not.toThrow();
  expect(repairNamedBiomeZones(repaired,named,entries,edges)).toBe(repaired);
  const onlyWrong=repairNamedBiomeZones({...saved,biomes:[wrong,natural]},named,entries,edges);
  expect(onlyWrong.biomes).toEqual([natural]);expect(onlyWrong.customBiomes).toBeUndefined();
  expect(compileNamedWorldImport(onlyWrong,entries,edges,bodies).omitted.some(e=>e.entryId===forest)).toBe(true);
 });
 it("reads back the exact complete feature multiset, rejecting missing or modified geometry and route metadata",()=>{
  const manifest=compileNamedWorldImport(transferPlan(),entries,edges,bodies),layerIds=new Map(manifest.layers.map((l,i)=>[l.key,"layer-"+i]));
  const stored=manifest.layers.flatMap(l=>l.features.map(f=>({layer_id:layerIds.get(l.key)!,lore_entry_id:f.entryId,kind:f.kind,geometry:f.geometry,label:f.label,note:f.note,valid_from:f.from,valid_to:f.to,style:f.style})));
  expect(verifyNamedImportFeatures(manifest,layerIds,stored.slice().reverse())).toBe(true);
  expect(verifyNamedImportFeatures(manifest,layerIds,stored.slice(1))).toBe(false);
  expect(verifyNamedImportFeatures(manifest,layerIds,stored.map(f=>f.lore_entry_id===a?{...f,geometry:[[.2,.32]]}:f))).toBe(false);
  expect(verifyNamedImportFeatures(manifest,layerIds,stored.map(f=>f.lore_entry_id===road?{...f,style:{...f.style,route_stop_ids:[b,a]}}:f))).toBe(false);
 });
 it("keeps an Annwn-sized 82-area and 98-settlement catalogue intact through reviewed export",()=>{
  const p=transferPlan();
  const extraAreas=Array.from({length:80},(_,i)=>e(uid(200+i),"region","Independent landform "+i,{"Atlas layer":"landform","Atlas ID":"M-"+i}));
  const extraSites=Array.from({length:96},(_,i)=>e(uid(400+i),"settlement","Additional Town "+i));
  const es=[...entries,...extraAreas,...extraSites],ls=[...edges,...extraAreas.map((v,i)=>link(v.id,i%2===0?main:island)),...extraSites.map((v,i)=>link(v.id,i%2===0?main:island))];
  const bigG=namedGeographySchema.parse({...g,areas:[...g.areas,...extraAreas.map((v,i)=>({entryId:v.id,name:v.name,parentEntryId:i%2===0?main:island,kind:"land",layer:"landform",geometry:i%2===0?regionRing:box(.67,.28,.18,.27),note:"Reviewed"}))]});
  const bigNamed=materializeNamedGeography(bigG,coast,namedCatalog(es,ls,world,coast))!;
  const old=new Map(p.generationOverlays!.namedSites!.items.map(s=>[s.entryId,s]));
  const targets=namedSiteTargets(es,ls,bigNamed,bodies);
  const allSites=namedSitesSchema.parse({realmId:realm,approved:true,items:targets.map(t=>{
   const prior=old.get(t.entry.id);
   if(prior)return {...prior,basis:t.basis};
   const index=extraSites.findIndex(e=>e.id===t.entry.id),x=index%2===0 ? .15 : .68;
   const point:Pt=[x+(Math.floor(index/2)%8)*.01,.25+Math.floor(index/16)*.02];
   return {entryId:t.entry.id,name:t.entry.name,type:t.entry.type,continentId:t.continentId,environment:t.environment,basis:t.basis,point,method:"manual",reason:"Reviewed",from:null,to:null};
  })});
  const routeTarget=namedRouteTargets(es,ls,bigNamed,allSites).find(t=>t.entry.id===road)!;
  const allRoutes=namedRoutesSchema.parse({...p.generationOverlays!.namedRoutes,items:p.generationOverlays!.namedRoutes!.items.map(r=>({...r,basis:routeTarget.basis}))});
  const full={...p,generationOverlays:{...p.generationOverlays!,namedGeography:bigNamed,namedSites:allSites,namedRoutes:allRoutes}};
  const result=compileNamedWorldImport(full,es,ls,bodies),features=result.layers.flatMap(l=>l.features);
  expect(bigNamed.areas).toHaveLength(82);
  expect(features.filter(f=>f.kind==="marker")).toHaveLength(98);
  expect(features.filter(f=>f.kind==="area"&&f.entryId!==lake)).toHaveLength(84);
  expect(result.linkedIdentities).toBe(184);
 });
 it("exports combined optional development layers without silently truncating at forty",()=>{
  const resource=Array.from({length:30},(_,i)=>({layer:"resources",kind:"marker",label:"Resource "+i,note:"Review",geometry:[[.2,.3]]}));
  const town=Array.from({length:25},(_,i)=>({layer:"settlements",kind:"marker",label:"Town "+i,note:"Review",geometry:[[.3,.4]]}));
  expect(generationOverlaysSchema.parse({development:[...resource,...town]}).development).toHaveLength(55);
  expect(()=>generationOverlaysSchema.parse({development:[...resource,...resource]})).toThrow();
 });
});
