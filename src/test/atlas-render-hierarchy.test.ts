import {describe,expect,it} from "vitest";
import {renderTargets,wholeAreaFrame,childSyncStatus,pendingDescendantUpdates,entryRenderScale,descendantFrames,childCoversOutline} from "@/lib/ek/atlas-render-hierarchy";
import {appendVisual,childArtworkFingerprint} from "@/lib/ek/atlas-visual-revisions";
import type {Feature,MapRow,Layer,LoreEntry} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
const p="00000000-0000-4000-8000-000000000001",id="00000000-0000-4000-8000-000000000002",cid="00000000-0000-4000-8000-000000000003",rid="00000000-0000-4000-8000-000000000004";
const map={id,project_id:p,realm_id:"realm",lore_entry_id:"world",scale:"world",width:4000,height:2000,image_path:p+"/maps/"+id+"/v1.webp",style_ref:"builtin:satellite",visual_artwork:null} as MapRow;
const child={...map,id:cid,lore_entry_id:"continent",scale:"continent",parent_map_id:id,transform:[.4,0,.1,0,.8,.1],image_path:p+"/maps/"+cid+"/v1.webp",calibration_status:"calibrated"} as MapRow;
const outline:Pt[]=[[.2,.2],[.21,.2],[.21,.24],[.2,.24]];
const area=(id:string,entry:string|null,geometry=outline)=>({id,map_id:map.id,lore_entry_id:entry,layer_id:"land",kind:"area",style:{},geometry,is_secret:false,valid_from:null,valid_to:null}) as Feature;
const lore=(id:string,type:string,properties:unknown[]=[])=>({id,name:id,type,realm_id:"realm",properties,is_secret:false}) as LoreEntry;
const entries=[lore("world","world"),lore("continent","continent"),lore("country","kingdom"),lore("state","region",[{key:"Atlas layer",value:"administrative"}]),lore("region","region")];
const edges=[["continent","world"],["country","continent"],["state","country"],["region","state"]].map(([source_id,target_id])=>({source_id,target_id,rel_type:"located_within"}));
const layers=[{id:"land",category:"landmass"} as Layer];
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
