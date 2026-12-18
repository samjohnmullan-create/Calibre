import {expect, it, vi} from "vitest";
import type {MapRow, Feature, Layer} from "@/lib/ek/api";
import {landDigest, strokesOnLand, type DrawLand} from "@/lib/ek/atlas-drawing";
import {drawingCoasts, previousDrawingRing, checkDrawings} from "@/lib/ek/atlas-drawing-store";
import {retiredLandStrip} from "@/lib/ek/ai/atlas-draw-render";

vi.mock("@/integrations/supabase/client", () => ({supabase:{}}));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({generateMap:vi.fn(),loadImage:vi.fn()}));

const land:DrawLand={
  id:"dc2516d4-7a72-4312-baec-8cbd2563c542",name:"First",strokes:[],
  ring:[[.1,.2],[.8,.2],[.8,.8],[.1,.8]],
};
const edit:DrawLand={...land,ring:[[.1,.2],[.55,.2],[.55,.8],[.1,.8]]};
const feature={id:land.id,label:land.name,kind:"area",geometry:land.ring,layer_id:"coast",
  style:{atlas_draw:{version:1,strokes:[]}}} as unknown as Feature;
const layers=[{id:"coast",project_id:"p",category:"landmass",visible:true,locked:false}] as Layer[];
const revision="cf91c07d-9026-46d1-9dc6-aae765e84d99";
const digest=landDigest(land);
const path="p/maps/m/blank-v1.webp";
const map={id:"m",project_id:"p",image_path:path,width:3840,height:1920,
  visual_artwork:{version:1,basis:path,active:revision,revisions:[{
    id:revision,path:"p/maps/m/visual-"+revision+".png",createdAt:"2026-12-15T00:00:00Z",
    kind:"terrain",width:3840,height:1920,children:[],terrain:{[land.id]:digest},
  }]}} as unknown as MapRow;

it("allows an existing rendered land to change shape, with its identity and layer still protected",()=>{
  expect(checkDrawings(map,[feature],layers,[],[edit])).toBe(layers[0]);
  expect(()=>checkDrawings(map,[feature],layers,[],[])).toThrow(/cannot be removed/);
  expect(()=>checkDrawings(map,[feature],[{...layers[0],locked:true}],[],[edit])).toThrow(/unlock/);
  const political={...layers[0],id:"countries",category:"political"} as Layer;
  const country={...feature,layer_id:political.id,id:"other",style:{}} as Feature;
  expect(()=>checkDrawings(map,[feature,country],[...layers,political],[],[edit])).toThrow(/political/);
});

it("retains the original shoreline over multiple edits for a given artwork digest",()=>{
  const coasts=drawingCoasts(map,feature,edit);
  const saved={...feature,geometry:edit.ring,style:{atlas_draw:{version:1,strokes:[],coasts}}} as unknown as Feature;
  expect(previousDrawingRing(saved,digest)).toEqual(land.ring);
  expect(previousDrawingRing(saved,landDigest(edit))).toBeNull();
  expect(drawingCoasts(map,saved,{...edit,ring:[[.1,.2],[.3,.2],[.3,.8],[.1,.8]]})).toEqual(coasts);
  expect(drawingCoasts(map,saved,land)).toBeUndefined();
});

it("restores vacated pixels only and keeps islands and untouched open ocean",()=>{
  const island:DrawLand={...land,id:"other",ring:[[.65,.45],[.75,.45],[.75,.55],[.65,.55]]};
  const strip=retiredLandStrip([land.ring],[edit,island],100,50,20,10);
  expect([20,60,70,85].map(x=>strip[5*100+x])).toEqual([0,1,0,0]);
});

it("drops old brush edges beyond an edited coast while retaining through-strokes",()=>{
  const painted:DrawLand={...edit,strokes:[
    {brush:"beach",points:[[.56,.45]],width:.1},
    {brush:"river",points:[[.02,.45],[.8,.45]],width:.01},
    {brush:"forest",points:[[.3,.3]],width:.05}
  ]};
  expect(strokesOnLand(painted).map(s=>s.brush)).toEqual(["river","forest"]);
});

it("permits new continents on rendered worlds but protects the registered original coast",()=>{
 const imported={...map,scale:"world",parent_map_id:null,image_path:"p/maps/m/v1.webp",visual_artwork:null} as MapRow;
 const original:[[number,number],[number,number],[number,number],[number,number]]=[[.1,.1],[.3,.1],[.3,.3],[.1,.3]];
 const added:DrawLand={...land,ring:[[.55,.5],[.7,.5],[.7,.7],[.55,.7]]};
 expect(checkDrawings(imported,[],layers,[],[added],[original])).toBe(layers[0]);
 expect(()=>checkDrawings(imported,[],layers,[],[land],[original])).toThrow(/overlaps/);
 expect(()=>checkDrawings(imported,[],layers,[],[added])).toThrow(/Trace the existing continents/);
 const traced={...feature,id:"original",geometry:original,style:{}};
 expect(checkDrawings(imported,[traced],layers,[],[added])).toBe(layers[0]);
});
