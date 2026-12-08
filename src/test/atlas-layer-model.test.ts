// @vitest-environment node
import {describe,it,expect} from "vitest";
import {atlasLayers,atlasLayerIds,atlasLayerBasisSchema,acceptedPhysicalBasis,buildAtlasLayerBasis,layerRevision,physicalLayerValues,reviewAtlasLayers,type AtlasLayerId,type PhysicalLayerInputs} from "@/lib/ek/atlas-layer-model";
import {makeWorldPlan,worldPlanInputSchema,type WorldPlanDraft} from "@/lib/ek/world-plan";
const draft:WorldPlanDraft={lowlandM:90,peaks:[{x:.5,y:.5,m:2500,r:.1,name:"Peak"}],ridges:[],plateaus:[],rivers:[{name:"River",pts:[{x:.5,y:.5},{x:.8,y:.5}]}],lakes:[],biomes:[],notes:""};
const ring=[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}];
const plan=makeWorldPlan({...draft,landmasses:[ring]},{north:90,south:-90},40000);
const path="project/maps/map/v1.png";
const input:PhysicalLayerInputs={plan,aspect:2,spanKm:40000,latitudes:plan.latitudes,elevation:plan.elevation,water:plan,imagePath:path};
const basis=acceptedPhysicalBasis(plan,2,path);
const review=(patch:Partial<PhysicalLayerInputs>={})=>new Map(reviewAtlasLayers(basis,physicalLayerValues({...input,...patch})).map(r=>[r.id,r.status]));
describe("accepted Atlas layer basis",()=>{
 it("is a topologically ordered, independently versioned dependency graph",()=>{
  for(const [i,id] of atlasLayerIds.entries())for(const dep of atlasLayers[id].dependsOn)expect(atlasLayerIds.indexOf(dep)).toBeLessThan(i);
  expect(atlasLayers.naturalRegions.dependsOn).toContain("hydrology");
  expect(atlasLayers.politicalRegions.dependsOn).toContain("settlements");
  expect(atlasLayers.artwork.dependsOn).not.toContain("politicalRegions");
  expect(atlasLayers.artwork.dependsOn).not.toContain("settlements");
 });
 it("persists a validated basis without breaking old plans",()=>{
  expect(basis.records.map(r=>r.layer)).toEqual(["planet","coastlines","elevation","hydrology","climate","biomes","artwork"]);
  expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify({...plan,layerBasis:basis})))).toEqual({...plan,layerBasis:basis});
  expect(worldPlanInputSchema.parse(plan)).toEqual(plan);
  expect(review().get("elevation")).toBe("matches");
  expect(review().get("climate")).toBe("derived");
  expect(review().get("politicalRegions")).toBe("untracked");
 });
 it("flags downstream water, climate, biome and artwork review after terrain changes without mutating accepted data",()=>{
  const original=JSON.stringify(plan);
  const changed={...plan.elevation,lowlandM:200};
  const result=review({elevation:changed});
  expect(result.get("coastlines")).toBe("matches");expect(result.get("elevation")).toBe("edited");
  for(const id of ["hydrology","climate","biomes","artwork"] as const)expect(result.get(id)).toBe("review");
  expect(JSON.stringify(plan)).toBe(original);
 });
 it("distinguishes new lake edits, empty saved water and missing water",()=>{
  const changed=review({water:{rivers:[],lakes:[]}});
  expect(changed.get("hydrology")).toBe("edited");expect(changed.get("climate")).toBe("review");
  expect(review({water:null}).get("hydrology")).toBe("missing");
  expect(review({water:null}).get("climate")).toBe("review");
 });
 it("does not flag numerical terrain after renaming a peak, changing a note or rebinding source path",()=>{
  const model={...plan.elevation,sourceImagePath:path,notes:"Changed notes",peaks:plan.elevation.peaks.map(p=>({...p,name:"Named peak"}))};
  expect(review({elevation:model}).get("elevation")).toBe("matches");
  expect(review({elevation:model}).get("artwork")).toBe("matches");
 });
 it("preserves explicit wind settings and flags changed climate inputs",()=>{
  const latitudes={...plan.latitudes,wind:"east" as const};
  expect(worldPlanInputSchema.parse({...plan,latitudes}).latitudes).toEqual(latitudes);
  expect(review({latitudes}).get("planet")).toBe("edited");
  expect(review({latitudes}).get("climate")).toBe("review");
 });
 it("does not require a new painting when political or trade geography changes",()=>{
  const values=Object.fromEntries(atlasLayerIds.map(id=>[id,{v:1}]));
  const all=buildAtlasLayerBasis(values);
  const rows=reviewAtlasLayers(all,{...values,politicalRegions:{v:2}},new Set<AtlasLayerId>(atlasLayerIds));
  expect(rows.find(r=>r.id==="politicalRegions")?.status).toBe("edited");
  expect(rows.find(r=>r.id==="infrastructure")?.status).toBe("review");
  expect(rows.find(r=>r.id==="artwork")?.status).toBe("matches");
 });
 it("rejects malformed dependency references and duplicate records",()=>{
  const records=basis.records.map(r=>r.layer==="elevation"?{...r,inputs:{coastlines:layerRevision("wrong")}}:r);
  expect(atlasLayerBasisSchema.safeParse({version:1,records}).success).toBe(false);
  expect(atlasLayerBasisSchema.safeParse({version:1,records:[...basis.records,basis.records[0]]}).success).toBe(false);
  expect(layerRevision({b:2,a:1})).toBe(layerRevision({a:1,b:2}));
 });
});
