// @vitest-environment node
import {describe,it,expect} from "vitest";
import {bindingAnchors,bindableLore,bindingAtYear,materializeLoreBindings,relatedBindingAnchors,validateLorePlacements,unboundDevelopment,type BindableLore,type LoreBinding} from "@/lib/ek/atlas-lore-bindings";
import {changeGuidedDraft,guidedDraftSchema,guidedRequestSchema,canRenderGuided,type GuidedDraft} from "@/lib/ek/atlas-guided-draft";
import {makeWorldPlan,worldPlanInputSchema,type WorldPlan} from "@/lib/ek/world-plan";
import {atlasMapQueueMetaSchema} from "@/lib/ek/atlas-map-queue";
import {featureYearAllowed} from "@/lib/ek/atlas-integrity";
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const realm=uuid(1),otherRealm=uuid(2),land=[[.1,.2],[.9,.2],[.9,.65],[.1,.65]] as [number,number][],west=[[.1,.2],[.5,.2],[.5,.65],[.1,.65]] as [number,number][],east=[[.5,.2],[.9,.2],[.9,.65],[.5,.65]] as [number,number][];
const request=guidedRequestSchema.parse({projectId:uuid(3),size:"2048x1024",styleRef:"builtin:painted",label:"World",brief:"",context:"",regionDensity:"sparse",north:90,south:-90,spanKm:40000,continentCount:1,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",landBalance:"balanced",islandDensity:"sparse",reliefDetail:"natural",approvedCoastlines:{version:1,proceduralSeed:42,poles:{north:"ocean",south:"ocean"},rings:[land]}});
const physical:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:[land],polarSettings:request.approvedCoastlines.poles,coastlineSeed:42,coastlineSource:"procedural"};
const approved=():GuidedDraft=>guidedDraftSchema.parse({version:1,request,coastlineLocked:true,physical,approved:["elevation","hydrology","climate","biomes"],generated:["elevation","hydrology","climate","biomes"],regions:[{label:"West",note:"",geometry:west},{label:"East",note:"",geometry:east}],regionsApproved:true,development:{approved:["resources","settlements","infrastructure"],resources:[{layer:"resources",kind:"marker",label:"Forest site",note:"",geometry:[[.3,.4]]}],settlements:[{layer:"settlements",kind:"marker",label:"Town 1",note:"",geometry:[[.35,.4]]},{layer:"settlements",kind:"marker",label:"Town 2",note:"",geometry:[[.75,.4]]}],infrastructure:[{layer:"infrastructure",kind:"line",label:"Road",note:"",geometry:[[.35,.4],[.75,.4]]}]},planning:null,error:null});
const record=(n:number,type:string,patch:Partial<BindableLore>={}):BindableLore=>({id:uuid(n),realm_id:realm,type,name:type+" "+n,is_secret:false,properties:[],start_year:null,end_year:null,...patch});
const kingdom=record(10,"kingdom",{start_year:0,end_year:100}),successor=record(11,"kingdom",{start_year:101}),culture=record(12,"civilisation"),city=record(13,"settlement",{start_year:20}),plant=record(14,"flora"),road=record(15,"road"),continent=record(16,"continent");
const entries=[kingdom,successor,culture,city,plant,road,continent];
const binding=(n:number,kind:LoreBinding["kind"],entryId:string,anchor=0,from:number|null=null,to:number|null=null):LoreBinding=>({id:uuid(100+n),kind,entryId,anchor,from,to});
const start=()=>changeGuidedDraft(approved(),{kind:"setBindingRealm",realmId:realm});
const add=(d:GuidedDraft,b:LoreBinding)=>changeGuidedDraft(d,{kind:"addLoreBinding",binding:b});
describe("guided lore placements and history",()=>{
 it("links existing entries only to approved anchors, with no physical edits",()=>{
  let d=start();const old=JSON.stringify(d.physical);
  expect(bindingAnchors(d,"political")).toHaveLength(2);
  expect(bindingAnchors({...d,regionsApproved:false},"political")).toEqual([]);
  expect(bindingAnchors({...d,development:{approved:[]}},"settlement")).toEqual([]);
  expect(()=>add(d,binding(1,"political",kingdom.id,99))).toThrow();
  d=add(d,binding(1,"political",kingdom.id));d=add(d,binding(2,"culture",culture.id));d=add(d,binding(3,"settlement",city.id));
  expect(materializeLoreBindings(d)).toBeUndefined();
  expect(unboundDevelopment(d)).toHaveLength(4);
  const set=validateLorePlacements(materializeLoreBindings(d,true)!,entries,physical);
  expect(set.items[0].geometry).toEqual(west);
  d=changeGuidedDraft(d,{kind:"approveLoreBindings"});
  expect(materializeLoreBindings(d)).toEqual(set);expect(unboundDevelopment(d)).toHaveLength(3);
  expect(JSON.stringify(d.physical)).toBe(old);expect(canRenderGuided(d)).toBe(true);
  expect(()=>add(d,binding(4,"resource",plant.id))).toThrow(/Reopen/);
  expect(()=>changeGuidedDraft(d,{kind:"setBindingRealm",realmId:otherRealm})).toThrow();
 });
 it("uses actual lore lifetimes and local inclusive years for successive political regions",()=>{
  let d=start();d=add(d,binding(1,"political",kingdom.id));d=add(d,binding(2,"political",successor.id));
  const set=materializeLoreBindings(d,true)!;
  expect(validateLorePlacements(set,entries,physical)).toEqual(set);
  expect(bindingAtYear(set.items[0],kingdom,100)).toBe(true);expect(bindingAtYear(set.items[1],successor,100)).toBe(false);
  expect(bindingAtYear(set.items[0],kingdom,101)).toBe(false);expect(bindingAtYear(set.items[1],successor,101)).toBe(true);
  expect(()=>validateLorePlacements(set,[kingdom,{...successor,start_year:100}],physical)).toThrow(/Overlapping political/);
  expect(()=>validateLorePlacements({...set,items:[{...set.items[0],from:101}]},entries,physical)).toThrow(/lifetime/);
  expect(()=>validateLorePlacements({...set,items:[set.items[0],{...set.items[0],id:uuid(990)}]},entries,physical)).toThrow(/already linked/);
 });
 it("rejects changed, secret, draft, foreign-world and inappropriate lore",()=>{
  const d=add(start(),binding(1,"political",kingdom.id)),set=materializeLoreBindings(d,true)!;
  for(const bad of [{...kingdom,is_secret:true},{...kingdom,realm_id:otherRealm},{...kingdom,realm_id:null},{...kingdom,properties:[{key:"_canon_status",value:"draft"}]},{...kingdom,type:"character"}]){
   expect(bindableLore(bad,realm,"political")).toBe(false);expect(()=>validateLorePlacements(set,[bad],physical)).toThrow(/no longer canonical/);
  }
  expect(()=>validateLorePlacements(set,[],physical)).toThrow();
  expect(()=>validateLorePlacements({...set,items:[{...set.items[0],geometry:[[.05,.2],[.5,.2],[.5,.65],[.05,.65]]}]},entries,physical)).toThrow(/outside/);
 });
 it("suggests only geographically relevant anchors supported by active authored relationships",()=>{
  const d=add(start(),binding(1,"political",kingdom.id,0,0,100));
  const edge={source_id:city.id,target_id:kingdom.id,rel_type:"capital_of",valid_from:50,valid_to:90};
  expect(relatedBindingAnchors(d,city.id,"settlement",55,entries,[edge])).toEqual([0]);
  expect(relatedBindingAnchors(d,city.id,"settlement",95,entries,[edge])).toEqual([]);
  expect(relatedBindingAnchors(d,city.id,"settlement",null,entries,[edge])).toEqual([]);
  expect(relatedBindingAnchors(d,city.id,"settlement",55,entries,[{...edge,rel_type:"allied_with"}])).toEqual([]);
 });
 it("keeps independent lore anchors when downstream proposals are reopened",()=>{
  let d=start();for(const b of [binding(1,"continent",continent.id),binding(2,"political",kingdom.id),binding(3,"resource",plant.id),binding(4,"settlement",city.id),binding(5,"route",road.id)])d=add(d,b);
  d=changeGuidedDraft(d,{kind:"approveLoreBindings"});
  const next=changeGuidedDraft(d,{kind:"reopenDevelopment",layer:"settlements"});
  expect(next.loreBindings?.items.map(b=>b.kind)).toEqual(["continent","political","resource"]);
  expect(next.loreBindings?.approved).toBe(false);
  expect(d.loreBindings?.items).toHaveLength(5);
  const regions=changeGuidedDraft(d,{kind:"reopenRegions"});expect(regions.loreBindings?.items.map(b=>b.kind)).toEqual(["continent"]);
  expect(JSON.stringify(regions.physical)).toBe(JSON.stringify(d.physical));
 });
 it("round trips approved dated placements through background artwork and local timeline visibility",()=>{
  const d=changeGuidedDraft(add(start(),binding(1,"political",kingdom.id,0,30,60)),{kind:"approveLoreBindings"});
  const lorePlacements=materializeLoreBindings(d);
  const plan=worldPlanInputSchema.parse({...physical,generationOverlays:{lorePlacements,regions:d.regions,development:unboundDevelopment(d)}});
  const meta=atlasMapQueueMetaSchema.parse({plan,size:"2048x1024",styleRef:"builtin:painted",brief:"",regionDensity:"sparse",focusEntryId:null,label:"World"});
  expect(meta.plan.generationOverlays?.lorePlacements).toEqual(lorePlacements);
  const p=meta.plan.generationOverlays!.lorePlacements!.items[0],feature={lore_entry_id:p.entryId,valid_from:p.from,valid_to:p.to};
  expect(featureYearAllowed(feature,entries,29,false)).toBe(false);expect(featureYearAllowed(feature,entries,30,false)).toBe(true);expect(featureYearAllowed(feature,entries,60,false)).toBe(true);expect(featureYearAllowed(feature,entries,61,false)).toBe(false);
 });
});
