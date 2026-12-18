import {describe,expect,it} from "vitest";
import {renderTargets,childTargetFeatures,wholeAreaFrame,childSyncStatus,pendingDescendantUpdates,entryRenderScale,descendantFrames,childCoversOutline} from "@/lib/ek/atlas-render-hierarchy";
import {atlasAreas,areasAt,preferredAreaMap} from "@/lib/ek/atlas-area-navigation";
import {carryOver} from "@/lib/ek/ai/map-gen-client";
import {appendVisual,childArtworkFingerprint} from "@/lib/ek/atlas-visual-revisions";
import type {Feature,MapRow,Layer,LoreEntry} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
const p="00000000-0000-4000-8000-000000000001",id="00000000-0000-4000-8000-000000000002",cid="00000000-0000-4000-8000-000000000003",rid="00000000-0000-4000-8000-000000000004";
const map={id,project_id:p,realm_id:"realm",lore_entry_id:"world",scale:"world",width:4000,height:2000,image_path:p+"/maps/"+id+"/v1.webp",style_ref:"builtin:satellite",visual_artwork:null} as MapRow;
const child={...map,id:cid,lore_entry_id:"continent",scale:"continent",parent_map_id:id,transform:[.4,0,.1,0,.8,.1],image_path:p+"/maps/"+cid+"/v1.webp",calibration_status:"calibrated"} as MapRow;
const outline:Pt[]=[[.2,.2],[.21,.2],[.21,.24],[.2,.24]];
const area=(id:string,entry:string|null,geometry=outline)=>({id,map_id:map.id,lore_entry_id:entry,layer_id:entry==="region"||entry==="state"||entry==="country"?"political":"land",kind:"area",style:{},geometry,is_secret:false,valid_from:null,valid_to:null}) as Feature;
const lore=(id:string,type:string,properties:unknown[]=[])=>({id,name:id,type,realm_id:"realm",properties,is_secret:false}) as LoreEntry;
const entries=[lore("world","world"),lore("continent","continent"),lore("country","kingdom"),lore("state","region",[{key:"Atlas layer",value:"administrative"}]),lore("region","region")];
const edges=[["continent","world"],["country","continent"],["state","country"],["region","state"]].map(([source_id,target_id])=>({source_id,target_id,rel_type:"located_within"}));
const layers=[{id:"land",category:"landmass"} as Layer,{id:"political",category:"political"} as Layer];
describe("independent area renders",()=>{
 it("fits a tiny island without a minimum crop pixel threshold",()=>{
  const land:Pt[]=[[.923,.7],[.9232,.7],[.9232,.7003],[.923,.7003]];
  const frame=wholeAreaFrame(land,4000,2000)!;
  expect(frame.x1-frame.x0).toBeLessThan(.001);
  expect(land.every(([x,y])=>x>=frame.x0&&x<=frame.x1&&y>=frame.y0&&y<=frame.y1)).toBe(true);
 });
 it("uses geographic parents, leaves optional levels out, and offers an unnamed island",()=>{
  const all=[area("c","continent"),area("k","country"),area("s","state"),area("r","region"),area("i",null)];
  const targets=renderTargets(map,all,layers,entries,edges,[map,child]);
  expect(targets.map(t=>t.id).sort()).toEqual(["continent","i"]);
  expect(targets.find(t=>t.id==="continent")?.maps).toEqual([child]);
  expect(entryRenderScale(entries[3])).toBe("province");
  const sub={...child,lore_entry_id:"country",scale:"kingdom"};
  expect(renderTargets(sub,[area("r","region"),area("s","state")].map(f=>({...f,map_id:sub.id})),layers,entries,edges,[sub]).map(t=>t.id)).toEqual(["state"]);
  expect(renderTargets(sub,[{...area("r","region"),map_id:sub.id}],layers,entries,edges,[sub]).map(t=>t.id)).toEqual(["region"]);
 });
 it("creates physically sized town targets and refuses an off-map or duplicate footprint",()=>{
  const town=lore("town","settlement",[{key:"Settlement width (km)",value:"2"}]);
  const parent={...map,scale:"region",lore_entry_id:null,span_km:20};
  const pin={...area("town-pin","town"),kind:"marker",geometry:[[.5,.5]]} as Feature;
  const target=renderTargets(parent,[pin],layers,[town],[],[parent])[0];
  expect(target.scale).toBe("settlement");
  expect(target.rect!.x1-target.rect!.x0).toBeGreaterThanOrEqual(.1);
  expect(target.rect!.x1-target.rect!.x0).toBeLessThan(.25);
  expect(renderTargets(parent,[{...pin,geometry:[[.01,.01]]}],layers,[town],[],[parent])[0].reason).toMatch(/outside/);
  expect(renderTargets(parent,[pin,{...pin,id:"second"}],layers,[town],[],[parent])[0].reason).toMatch(/duplicate/);
 });
 it("excludes secret features, draft lore, and historical placements",()=>{
  expect(renderTargets(map,[{...area("s","continent"),is_secret:true},{...area("h","country"),valid_from:10},area("d","draft")],layers,[...entries,lore("draft","continent",[{key:"_canon_status",value:"draft"}])],edges,[map])).toEqual([]);
 });
 it("reports child changes, including a restored older revision, without modifying either map",()=>{
  const visual=appendVisual(map,{id:rid,path:p+"/maps/"+id+"/visual-"+rid+".webp",createdAt:"2026-12-17T00:00:00.000Z",kind:"blend",width:4000,height:2000,children:[cid],childBasis:{[cid]:childArtworkFingerprint(child)}});
  const parent={...map,visual_artwork:visual as never};
  expect(childSyncStatus(parent,child)).toBe("Up to date");
  expect(childSyncStatus(parent,{...child,image_path:"new"})).toBe("Update available");
  expect(childSyncStatus(parent,{...child,style_ref:"builtin:parchment"})).toBe("Different style");
  expect(childSyncStatus(parent,{...child,calibration_status:"approximate"})).toBe("Calibrate first");
  expect(pendingDescendantUpdates(parent,[parent,child,{...child,id:"grand",parent_map_id:child.id}])).toBe(true);
  expect(map.visual_artwork).toBeNull();
 });
});

it("projects a calibrated grandchild to its ancestor and stops at an uncalibrated link",()=>{
 const grand={...child,id:"grand",parent_map_id:child.id,transform:[.5,0,.1,0,.5,.1]} as MapRow;
 const frames=descendantFrames(map,[map,child,grand]);
 expect(frames.find(f=>f.map.id==="grand")?.transform[0]).toBeCloseTo(.2);
 expect(descendantFrames(map,[map,{...child,calibration_status:"approximate"},grand])).toHaveLength(1);
 expect(childCoversOutline(child,outline)).toBe(true);
});

describe("drawn political borders without lore",()=>{
 const islandEntry=lore("listing-isle","region");
 const island={...child,lore_entry_id:null,name:"Continent 6",scale:"continent",width:1024,height:1024} as MapRow;
 const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 const footprint={...area("island-outline",islandEntry.id,box(.1,.1,.8,.8)),map_id:island.id,layer_id:"land",style:{inherited_from:"world-island"}} as Feature;
 const border=(name:string,level:"country"|"state"|"region",geo:Pt[],parent:string|null=footprint.id):Feature=>({...area(name,null,geo),map_id:island.id,label:name,layer_id:"political",style:{atlas_border:level,...(parent?{atlas_parent:parent}:{})}});
 const jurfir=border("Jurfir","state",box(.15,.2,.2,.3));
 const linus=border("Linus","state",box(.36,.2,.2,.3));
 const millwood=border("Millwood","state",box(.57,.2,.2,.3));
 const all=[footprint,jurfir,linus,millwood];
 it("recognises Listing Isle's existing state boundaries as independently renderable, not the island itself",()=>{
  const targets=renderTargets(island,all,layers,[islandEntry],[],[map,island]);
  expect(targets.map(t=>t.name)).toEqual(["Jurfir","Linus","Millwood"]);
  expect(targets.every(t=>t.scale==="province"&&t.entryId===null&&t.rect&&!t.reason)).toBe(true);
  const areas=atlasAreas(island,targets,all,[],true);
  const selected=areasAt(areas,[.4,.3],new Set());
  expect(selected.map(a=>a.name)).toEqual(["Linus"]);
  const childMap={...island,id:"linus-map",parent_map_id:island.id,scale:"province",name:"Linus",image_path:"linus.webp"} as MapRow;
  const updated=renderTargets(island,all,layers,[islandEntry],[],[map,island,childMap]);
  expect(updated.find(t=>t.name==="Linus")?.maps).toEqual([childMap]);
  expect(preferredAreaMap(atlasAreas(island,updated,all,[childMap],true).find(a=>a.name==="Linus")!,island)?.id).toBe(childMap.id);
 });
 it("selects the direct country first, then keeps its states and remaps nested border links on the child",()=>{
  const country=border("Country","country",box(.12,.15,.65,.65));
  const state={...jurfir,style:{...jurfir.style,atlas_parent:country.id}};
  const region=border("Region","region",box(.2,.25,.1,.1),state.id);
  const features=[footprint,country,state,region,linus];
  const targets=renderTargets(island,features,layers,[islandEntry],[],[island]);
  expect(targets.map(t=>t.name)).toEqual(["Country","Linus"]);
  const target=targets[0];
  const carried=carryOver(childTargetFeatures(features,target),[1,0,0,0,1,0],"country-map",null);
  expect(carried.some(f=>f.label==="Linus")).toBe(false);
  const copiedState=carried.find(f=>f.label==="Jurfir")!,copiedRegion=carried.find(f=>f.label==="Region")!;
  expect(copiedRegion.style.atlas_parent).toBe(copiedState.id);
  expect(copiedState.style.atlas_parent).toBe(carried.find(f=>f.label==="Country")?.id);
  const countryMap={...island,id:"country-map",scale:"kingdom"} as MapRow;
  expect(renderTargets(countryMap,carried,layers,[islandEntry],[],[countryMap]).map(t=>t.name)).toEqual(["Jurfir"]);
  const stateTarget=renderTargets(countryMap,carried,layers,[islandEntry],[],[countryMap])[0];
  const deeper=carryOver(childTargetFeatures(carried,stateTarget),[1,0,0,0,1,0],"state-map",null);
  expect(renderTargets({...countryMap,id:"state-map",scale:"province"},deeper,layers,[islandEntry],[],[]).map(t=>t.name)).toEqual(["Region"]);
 });
 it("does not turn generic political overlays, proposals, secret or historical borders into render targets",()=>{
  const excluded=[{...jurfir,id:"generic",style:{}},{...jurfir,id:"secret",is_secret:true},{...jurfir,id:"historic",valid_to:12},{...jurfir,id:"proposal",style:{...jurfir.style,region_proposal:true}},{...jurfir,id:"wrong-layer",layer_id:"land"}];
  expect(renderTargets(island,[footprint,...excluded],layers,[islandEntry],[],[island])).toEqual([]);
 });
});


it("links Linus regions and local areas through successive independently rendered maps",()=>{
 const state={...child,id:"linus",name:"Linus",scale:"province",lore_entry_id:null} as MapRow;
 const parent={...area("state",null),map_id:state.id,label:"Linus",layer_id:"political",geometry:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]],style:{atlas_border:"state"}} as Feature;
 const region={...parent,id:"region",label:"Northern Linus",geometry:[[.1,.1],[.5,.1],[.5,.9],[.1,.9]],style:{atlas_border:"region",atlas_parent:parent.id}} as Feature;
 const local={...parent,id:"area",label:"Green Vale",geometry:[[.1,.1],[.3,.1],[.3,.4],[.1,.4]],style:{atlas_border:"area",atlas_parent:region.id}} as Feature;
 const features=[parent,region,local];
 const targets=renderTargets(state,features,layers,[],[],[state]);
 expect(targets.map(t=>[t.name,t.scale])).toEqual([["Northern Linus","region"]]);
 const regionMap={...state,id:"north",name:region.label,scale:"region",parent_map_id:state.id} as MapRow;
 const carried=carryOver(childTargetFeatures(features,targets[0]),[.6,0,0,0,1,0],regionMap.id,null);
 const areas=renderTargets(regionMap,carried,layers,[],[],[state,regionMap]);
 expect(areas.map(t=>[t.name,t.scale])).toEqual([["Green Vale","district"]]);
 expect(areas[0].rect).toBeTruthy();
 const areaMap={...regionMap,id:"vale",parent_map_id:regionMap.id,name:"Green Vale",scale:"district"} as MapRow;
 expect(renderTargets(regionMap,carried,layers,[],[],[state,regionMap,areaMap])[0].maps).toEqual([areaMap]);
});
