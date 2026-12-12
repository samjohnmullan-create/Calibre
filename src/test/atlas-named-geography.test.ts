// @vitest-environment node
import {describe,it,expect} from "vitest";
import type {Pt} from "@/lib/ek/geometry";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
import {MAX_NAMED_AREAS,namedGeographySchema,compactContinentSuggestionSchema,namedGeographyExportSchema,namedContinentAssignmentsSchema} from "@/lib/ek/atlas-named-geography-schema";
import {namedCatalog,mergeNamedRegionBatch,recoverNamedRegion,validateNamedLore,validateNamedExport,materializeNamedGeography,missingNamedRegions,namedRegionKind,waterOnly,prepareContinentMatches,mergeContinentMatches,namedAreaLayer,primaryRegionConflicts,reconcileNamedRegions,sphericalOutlineArea,largestMainlandReviewIssue,repairRequiredContinentMatches,validNamedContinentAnchor} from "@/lib/ek/atlas-named-geography";
import {regionBoundaryWithin} from "@/lib/ek/atlas-region-vectors";
import {changeGuidedDraft,guidedRequestSchema,guidedDraftSchema} from "@/lib/ek/atlas-guided-draft";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),main=uid(3),other=uid(4),project=uid(5);
const square=(x:number,y:number,w:number,h=w):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const coast=approvedCoastlinesSchema.parse({version:1,rings:[square(.08,.15,.50,.53),square(.7,.2,.22,.3)],poles:{north:"ice",south:"ice"}});
const make=(id:string,type:string,name:string,summary="",realm_id:string|null=realm)=>({id,type,name,summary,realm_id,is_secret:false});
const link=(source_id:string,target_id:string)=>({source_id,target_id,rel_type:"located_within",valid_from:null,valid_to:null});
const lands=Array.from({length:23},(_,i)=>make(uid(20+i),"region","Region "+i,"An inland region"));
const gulf=make(uid(60),"region","Great Gulf","The Great Gulf — a bite in the main continent's coast.");
const underground=make(uid(61),"region","Under-road belt","The Under-Road Belt — subsurface.");
const seas=Array.from({length:5},(_,i)=>make(uid(70+i),"region","Water "+i,"The Inner Sea — between continents."));
const entries=[make(world,"world","Annwn"),make(main,"continent","Mainland"),make(other,"continent","Other"),...lands,gulf,underground,...seas,make(uid(90),"region","Earth region","",uid(91))];
const edges=[link(main,world),link(other,world),...lands.map(e=>link(e.id,main)),link(gulf.id,main),link(underground.id,main),...seas.map(e=>link(e.id,world))];
const catalog=namedCatalog(entries,edges,world,coast)!;
const g=namedGeographySchema.parse({worldEntryId:world,realmId:realm,assignments:[{entryId:main,anchor:0},{entryId:other,anchor:1}],continentsApproved:true,areas:[],issues:[],approved:false});
describe("lore-first geography",()=>{
 it("loads all 30 region records, distinguishes marine and subsurface, and preserves the parent links",()=>{
  expect(catalog.regions).toHaveLength(30);
  expect(catalog.regions.filter(r=>r.parentEntryId===main)).toHaveLength(25);
  expect(catalog.regions.filter(r=>r.group===main)).toHaveLength(24);
  expect(catalog.regions.filter(r=>r.group==="marine")).toHaveLength(6);
  expect(namedRegionKind(underground)).toBe("subsurface");
  expect(namedRegionKind(make(uid(99),"region","Coastal hills","The Coastal Hills — above the sea"))).toBe("land");
 });
 it("clips land to the correct continent, allows intentional overlap, rejects wrong-parent and invalid proposals",()=>{
  const a=catalog.regions.find(r=>r.entry.id===lands[0].id)!,b=catalog.regions.find(r=>r.entry.id===lands[1].id)!;
  expect(recoverNamedRegion(a,square(.73,.25,.08),"Wrong continent",g,coast)).toBeNull();
  const merged=mergeNamedRegionBatch(g,[a,b],[{entryId:a.entry.id,geometry:square(.45,.32,.17),reason:"Eastern region"},{entryId:b.entry.id,geometry:square(.44,.33,.12),reason:"Overlapping habitat"}],coast,120000);
  expect(merged.recovered).toBe(2);
  expect(merged.next.areas.every(r=>regionBoundaryWithin(r.geometry,coast.rings[0]))).toBe(true);
  expect(missingNamedRegions(merged.next,catalog)).toHaveLength(28);
  const retry=mergeNamedRegionBatch(merged.next,[a],[],coast,120000);
  expect(retry.next.areas).toEqual(merged.next.areas);expect(retry.next.issues).toHaveLength(1);
 });
 it("keeps marine regions in water and revalidates parent identities on export",()=>{
  const sea=catalog.regions.find(r=>r.entry.id===seas[0].id)!;
  const a=recoverNamedRegion(sea,square(.54,.26,.13,.16),"Sea between landmasses",g,coast);
  expect(a).not.toBeNull();expect(waterOnly(a!.geometry,coast)).toBe(true);
  const approved={...g,areas:[a!],approved:true};
  const exported=materializeNamedGeography(approved,coast,catalog)!;
  expect(exported.continents[0].geometry).toEqual(coast.rings[0]);
  expect(validateNamedExport(exported,coast,catalog)).toEqual(exported);
  expect(()=>validateNamedExport({...exported,continents:[{...exported.continents[0],geometry:coast.rings[1]}]},coast,catalog)).toThrow(/match/);
  const target=catalog.regions.find(r=>r.entry.id===lands[0].id)!;
  const land=recoverNamedRegion(target,square(.2,.3,.1),"Land",g,coast)!;
  const changed=namedCatalog(entries,[...edges.filter(e=>e.source_id!==land.entryId),link(land.entryId,other)],world,coast);
  expect(()=>validateNamedLore({...g,areas:[land]},changed,coast)).toThrow(/parent continent/);
 });
 it("adds the early named stage without replacing the saved coastline or altering old drafts",()=>{
  const request=guidedRequestSchema.parse({projectId:project,brief:"Original",context:"",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:world,requestedBiomes:[],coastlineDetail:"exact",islandDensity:"lore",reliefDetail:"smooth",landBalance:"balanced",approvedCoastlines:coast,size:"2048x1024",styleRef:"builtin:painted",regionDensity:"moderate",label:"World"});
  const old=guidedDraftSchema.parse({version:1,request,coastlineLocked:true,physical:null,approved:[],planning:null,error:null,regionStage:"open"});
  let d=changeGuidedDraft(old,{kind:"setNamedContinents",realmId:realm,assignments:g.assignments});
  d=changeGuidedDraft(d,{kind:"approveNamedContinents",allowMissing:false});
  expect(d.regionStage).toBe("open");
  d=changeGuidedDraft(d,{kind:"approveNamedRegions",allowMissing:true});
  expect(d.namedGeography?.approved).toBe(true);expect(d.regionStage).toBe("skipped");
  expect(d.request.approvedCoastlines).toEqual(old.request.approvedCoastlines);
  expect(old.namedGeography).toBeUndefined();
  expect(changeGuidedDraft(d,{kind:"reopenNamedRegions"}).regionStage).toBe("open");
  expect(changeGuidedDraft(d,{kind:"unlock"}).namedGeography).toBeUndefined();
 });
});

describe("compact missing-continent matching",()=>{
 it("never overwrites the existing manual mainland assignment and rejects reused anchors",()=>{
  const fixed=[{entryId:main,anchor:0}],plan=prepareContinentMatches(catalog,coast,fixed);
  const otherIndex=catalog.continents.findIndex(e=>e.id===other),mainIndex=catalog.continents.findIndex(e=>e.id===main);
  expect(plan.missing.map(m=>m.entry.id)).toEqual([other]);
  expect(plan.summary[0].fixedLore).toBe(mainIndex);
  expect(plan.summary[0]).not.toHaveProperty("outline");
  expect(mergeContinentMatches(catalog,coast,plan,[{lore:mainIndex,anchor:1},{lore:otherIndex,anchor:0},{lore:otherIndex,anchor:1}])).toEqual([...fixed,{entryId:other,anchor:1}]);
  expect(fixed).toEqual([{entryId:main,anchor:0}]);
 });
 it("recognises a unique explicit polar outline without confusing its large rectangular area with a mainland",()=>{
  const polar=make(uid(98),"continent","South pole","The South Pole of Annwn — permanent land.");
  const polarCoast=approvedCoastlinesSchema.parse({...coast,rings:[...coast.rings,square(0,.85,1,.15)],poles:{north:"ice",south:"land"}});
  const c=namedCatalog([...entries,polar],[...edges,link(polar.id,world)],world,polarCoast)!;
  const plan=prepareContinentMatches(c,polarCoast,[{entryId:main,anchor:0}]);
  expect(plan.fixed).toContainEqual({entryId:polar.id,anchor:2});
  expect(plan.missing.map(m=>m.entry.id)).toEqual([other]);
 });
});

describe("classified Atlas layers",()=>{
 const classified=(id:string,type:string,name:string,layer:string)=>({...make(id,type,name),properties:[{key:"Atlas layer",value:layer}]});
 it("distinguishes sovereign states, jurisdictions, physical features and legacy regions",()=>{
  expect(namedAreaLayer(make(uid(101),"kingdom","State"))).toBe("state");
  expect(namedAreaLayer(make(uid(102),"territory","Road compact"))).toBe("political");
  expect(namedAreaLayer(make(uid(103),"region","Old region"))).toBe("unclassified");
  expect(namedAreaLayer(classified(uid(104),"region","Crown Hills","landform"))).toBe("landform");
 });
 it("refines same-layer primary overlaps without trimming political or physical overlays",()=>{
  const p=classified(uid(105),"region","Plain","region"),q=classified(uid(106),"region","Marches","region"),h=classified(uid(107),"region","Hills","landform"),s=classified(uid(108),"territory","Customs area","political");
  const c=namedCatalog([...entries,p,q,h,s],[...edges,...[p,q,h,s].map(e=>link(e.id,main))],world,coast)!;
  const outline=square(.16,.25,.20),over=square(.30,.25,.20);
  const placed=[p,q,h,s].map((e,i)=>recoverNamedRegion(c.regions.find(t=>t.entry.id===e.id)!,i===1?over:outline,"Approximate",g,coast)!);
  expect(placed.every(Boolean)).toBe(true);
  const draft={...g,areas:placed};
  expect(primaryRegionConflicts(draft,c)).toHaveLength(1);
  expect(()=>validateNamedLore({...draft,approved:true},c,coast)).toThrow(/overlap/);
  const result=reconcileNamedRegions(draft,c,coast,120000);
  expect(primaryRegionConflicts(result.next,c)).toHaveLength(0);
  expect(result.refined).toBe(1);
  expect(result.next.areas.find(a=>a.entryId===h.id)?.geometry).toEqual(placed[2].geometry);
  expect(result.next.areas.find(a=>a.entryId===s.id)?.geometry).toEqual(placed[3].geometry);
  expect(()=>validateNamedLore({...result.next,approved:true},c,coast)).not.toThrow();
  expect(draft.areas).toEqual(placed);
 });
});

describe("island-rich continent assignment capacity",()=>{
 it("keeps high outline indices valid through Spark matching and export",()=>{
  const islands=Array.from({length:98},(_,i)=>square(.02+(i%14)*.068,.02+Math.floor(i/14)*.015,.004,.004));
  const richCoast=approvedCoastlinesSchema.parse({...coast,rings:[...coast.rings,...islands]});
  const island=make(uid(200),"continent","Far Isles","An archipelago");
  const c=namedCatalog([...entries,island],[...edges,link(island.id,world)],world,richCoast)!;
  const plan=prepareContinentMatches(c,richCoast,g.assignments);
  const lore=c.continents.findIndex(e=>e.id===island.id);
  const suggestions=compactContinentSuggestionSchema.parse({matches:[{lore,anchor:99}]});
  const assignments=namedContinentAssignmentsSchema.parse(mergeContinentMatches(c,richCoast,plan,suggestions.matches));
  expect(assignments).toContainEqual({entryId:island.id,anchor:99});
  const exported=materializeNamedGeography({...g,assignments,approved:true},richCoast,c)!;
  expect(namedGeographyExportSchema.parse(exported).continents.find(a=>a.anchor===99)?.geometry).toEqual(richCoast.rings[99]);
  expect(()=>compactContinentSuggestionSchema.parse({matches:[{lore,anchor:100}]})).toThrow();
 });
});

describe("large lore-driven geography and ocean basins",()=>{
 const classified=(id:string,name:string,layer:string,kind:string)=>({...make(id,"region",name),properties:[{key:"Atlas layer",value:layer},{key:"Region kind",value:kind}]});
 it("supports Annwn-sized catalogues beyond 80 without allowing unbounded counts or duplicate identities",()=>{
  const large=Array.from({length:120},(_,i)=>({entryId:uid(300+i),parentEntryId:main,kind:"land" as const,layer:"landform" as const,name:"Feature "+i,geometry:square(.12,.25,.05),note:"Independent geographic layer"}));
  const expanded=namedGeographySchema.parse({...g,areas:large});
  expect(expanded.areas).toHaveLength(120);
  expect(namedGeographyExportSchema.parse({worldEntryId:world,realmId:realm,continents:[{entryId:main,anchor:0,name:"Mainland",geometry:coast.rings[0]}],areas:large}).areas).toHaveLength(120);
  expect(()=>namedGeographySchema.parse({...g,areas:[...large,large[0]]})).toThrow();
  expect(()=>namedGeographySchema.parse({...g,areas:Array.from({length:MAX_NAMED_AREAS+1},(_,i)=>({...large[0],entryId:uid(900+i)}))})).toThrow();
 });
 it("retains more than 80 reviewed entries across successive batches",()=>{
  const targets=Array.from({length:82},(_,i)=>classified(uid(600+i),"Feature "+i,"landform","land"));
  const c=namedCatalog([...entries,...targets],[...edges,...targets.map(e=>link(e.id,main))],world,coast)!;
  let draft=g;
  for(let start=0;start<targets.length;start+=20){
   const batch=targets.slice(start,start+20).map(e=>c.regions.find(t=>t.entry.id===e.id)!);
   const result=mergeNamedRegionBatch(draft,batch,batch.map(t=>({entryId:t.entry.id,geometry:square(.15,.25,.08),reason:"Independent feature"})),coast,220000);
   expect(result.recovered).toBe(batch.length);draft=result.next;
  }
  expect(draft.areas).toHaveLength(82);
  expect(draft.issues).toHaveLength(0);
  expect(validateNamedLore({...draft,approved:true},c,coast).areas).toHaveLength(82);
 });
 it("classifies named ocean basins independently of seas and keeps their geometry in water",()=>{
  const ocean=classified(uid(500),"The Long Deep","ocean","marine");
  const c=namedCatalog([...entries,ocean],[...edges,link(ocean.id,world)],world,coast)!;
  const target=c.regions.find(t=>t.entry.id===ocean.id)!;
  expect(namedAreaLayer(ocean)).toBe("ocean");
  expect(namedRegionKind(ocean)).toBe("marine");
  expect(target.group).toBe("marine");expect(target.parentEntryId).toBeNull();
  expect(namedAreaLayer(gulf)).toBe("marine");
  const basin=recoverNamedRegion(target,square(.1,.75,.4,.18),"Reviewed open water core",g,coast);
  expect(basin?.layer).toBe("ocean");expect(waterOnly(basin!.geometry,coast)).toBe(true);
  expect(recoverNamedRegion(target,square(.2,.25,.1),"Wrongly on land",g,coast)).toBeNull();
  expect(validateNamedLore({...g,areas:[basin!],approved:true},c,coast).areas[0].layer).toBe("ocean");
 });
});
describe("explicit largest mainland constraint",()=>{
 const ranked={...entries.find(e=>e.id===main)!,properties:[{key:"Landmass size rank",value:"1"}]};
 const polar=make(uid(700),"continent","South Pole","The South Pole of the world");
 const polarCoast=approvedCoastlinesSchema.parse({...coast,rings:[...coast.rings,square(0,.85,1,.15)],poles:{north:"ice",south:"land"}});
 const c=namedCatalog([...entries.filter(e=>e.id!==main),ranked,polar],[...edges,link(polar.id,world)],world,polarCoast)!;
 it("reserves the largest non-polar outline from explicit lore without a model call",()=>{
  const plan=prepareContinentMatches(c,polarCoast,[]);
  expect(plan.fixed).toContainEqual({entryId:main,anchor:0});
  expect(plan.fixed).toContainEqual({entryId:polar.id,anchor:2});
  expect(largestMainlandReviewIssue(c,polarCoast,plan.fixed)).toBeNull();
  expect(plan.summary[0].surfaceArea).toBeGreaterThan(plan.summary[1].surfaceArea);
 });
 it("never silently changes manual identities, but flags a wrong largest-mainland mapping",()=>{
  const manual=[{entryId:main,anchor:1},{entryId:other,anchor:0}];
  const plan=prepareContinentMatches(c,polarCoast,manual);
  expect(plan.fixed).toEqual([...manual,{entryId:polar.id,anchor:2}]);
  expect(largestMainlandReviewIssue(c,polarCoast,plan.fixed)).toContain("#1");
  expect(manual).toEqual([{entryId:main,anchor:1},{entryId:other,anchor:0}]);
 });
 it("uses physical surface area rather than a distorted polar map rectangle",()=>{
  expect(sphericalOutlineArea(square(0,0,1,.1))).toBeLessThan(sphericalOutlineArea(square(.3,.35,.3,.3)));
  expect(sphericalOutlineArea(square(0,0,1,1))).toBeCloseTo(1,10);
 });
});

describe("explicit repair of legacy continent assignments",()=>{
 const ranked={...entries.find(e=>e.id===main)!,properties:[{key:"Landmass size rank",value:"1"}]};
 const north={...make(uid(801),"continent","North Pole","The North Pole of Annwn"),properties:[{key:"Landmass type",value:"north pole"},{key:"Polar surface",value:"ice"}]};
 const south={...make(uid(802),"continent","South Pole","The South Pole of Annwn"),properties:[{key:"Landmass type",value:"south pole"},{key:"Polar surface",value:"land"}]};
 const islands={...make(uid(803),"continent","Archipelago"),properties:[{key:"Landmass type",value:"island arc"}]};
 const legacyCoast=approvedCoastlinesSchema.parse({...coast,rings:[...coast.rings,square(0,0,1,.08),square(0,.85,1,.15),square(.61,.72,.025)],poles:{north:"land",south:"land"}});
 const es=[...entries.filter(e=>e.id!==main),ranked,north,south,islands],ls=[...edges,link(north.id,world),link(south.id,world),link(islands.id,world)];
 const c=namedCatalog(es,ls,world,legacyCoast)!;
 it("repairs a misplaced Great Land and occupied largest mainland without moving the silhouette or guessing a displaced identity",()=>{
  const legacy=[{entryId:main,anchor:3},{entryId:other,anchor:0},{entryId:north.id,anchor:2},{entryId:islands.id,anchor:4}];
  const before=JSON.stringify({legacy,legacyCoast});
  expect(validNamedContinentAnchor(ranked,3,legacyCoast)).toBe(false);
  expect(()=>validateNamedLore({...g,assignments:legacy},c,legacyCoast)).toThrow(/polar or non-polar/);
  const repair=repairRequiredContinentMatches(c,legacyCoast,legacy);
  expect(repair.removed).toEqual(legacy.slice(0,2));
  expect(repair.added).toEqual(expect.arrayContaining([{entryId:main,anchor:0},{entryId:south.id,anchor:3}]));
  expect(repair.next).toContainEqual({entryId:islands.id,anchor:4});
  expect(repair.next.some(a=>a.entryId===other)).toBe(false);
  expect(largestMainlandReviewIssue(c,legacyCoast,repair.next)).toBeNull();
  expect(()=>validateNamedLore({...g,assignments:repair.next},c,legacyCoast)).not.toThrow();
  expect(JSON.stringify({legacy,legacyCoast})).toBe(before);
 });
 it("preserves additional reviewed island outlines on the correctly ranked mainland",()=>{
  const manual=[{entryId:main,anchor:0},{entryId:main,anchor:4},{entryId:other,anchor:1},{entryId:north.id,anchor:2},{entryId:south.id,anchor:3}];
  const repair=repairRequiredContinentMatches(c,legacyCoast,manual);
  expect(repair.next).toEqual(manual);
  expect(repair.removed).toEqual([]);
 });
 it("warns about the authored floating northern pole even when the saved silhouette uses land",()=>{
  expect(c.polarIssues).toHaveLength(1);
  expect(c.polarIssues![0]).toContain("North Pole lore specifies floating sea ice");
  const corrected=namedCatalog(es,ls,world,{...legacyCoast,poles:{north:"ice",south:"land"}})!;
  expect(corrected.polarIssues).toEqual([]);
  expect(corrected.continents.some(e=>e.id===north.id)).toBe(false);
 });
});
