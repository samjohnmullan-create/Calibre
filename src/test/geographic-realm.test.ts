// @vitest-environment node
import {describe,it,expect} from "vitest";
import {effectiveAtlasLore,resolveGeographicRealms,atlasGeographicScope} from "@/lib/ek/geographic-realm";
import {coastlineLoreScope,coastlineLandmassCounts,landmassRole} from "@/lib/ek/atlas-silhouette-lore";
const entry=(id:string,type:string,realm_id:string|null,summary?:string)=>({id,name:id,type,realm_id,summary});
const link=(source_id:string,target_id:string)=>({source_id,target_id,rel_type:"located_within",valid_from:null,valid_to:null});
describe("geographic world membership",()=>{
 it("follows an unassigned continent and region hierarchy without importing other worlds",()=>{
  const entries=[entry("annwn","world","a"),entry("earth","world","b"),entry("mainland","continent",null),entry("region","region",null),entry("city","settlement",null),entry("australia","continent","b"),entry("loose","continent",null)];
  const edges=[link("mainland","annwn"),link("region","mainland"),link("city","region"),link("annwn","loose")];
  const resolved=resolveGeographicRealms(entries,edges);
  expect(resolved.get("city")?.realmId).toBe("a");expect(resolved.get("loose")?.status).toBe("unassigned");
  const effective=effectiveAtlasLore(entries,edges);
  expect(coastlineLoreScope(effective,"annwn").map(e=>e.id)).toEqual(["annwn","mainland"]);
  expect(atlasGeographicScope(effective,"annwn").map(e=>e.id)).toEqual(["annwn","mainland","region","city"]);
  expect(entries[2].realm_id).toBeNull();
 });
 it("keeps conflicts and multi-world habitats out, ignores dated/reversed/secret/draft links and handles cycles",()=>{
  const entries=[entry("a","world","a"),entry("b","world","b"),entry("biome","biome",null),entry("conflict","continent","a"),entry("dated","region",null),entry("cycle1","region",null),entry("cycle2","region",null),{...entry("secret","region","a"),is_secret:true},{...entry("draft","region","a"),properties:[{key:"_canon_status",value:"draft"}]},entry("child","region",null)];
  const edges=[link("biome","a"),link("biome","b"),link("conflict","b"),{...link("dated","a"),valid_from:1},link("cycle1","cycle2"),link("cycle2","cycle1"),link("child","secret"),link("child","draft")];
  const resolved=resolveGeographicRealms(entries,edges);
  expect(resolved.get("biome")?.status).toBe("ambiguous");expect(resolved.get("conflict")?.status).toBe("conflict");
  for(const id of ["dated","cycle1","cycle2","child"])expect(resolved.get(id)?.realmId).toBeNull();
  expect(effectiveAtlasLore(entries,edges).map(e=>e.id)).toEqual(["a","b"]);
 });
 it("counts polar land separately and never treats an island arc as a major mainland",()=>{
  const rows=[...Array.from({length:7},(_,i)=>entry("mainland"+i,"continent","a","A continent with islands.")),entry("north","continent","a","The North Pole of a world — frozen ocean and islands."),entry("south","continent","a","The South Pole of a world — ice and rock."),entry("west","continent","a","The Western Isles — a volcanic island arc far west.")];
  expect(coastlineLandmassCounts(rows,{north:"ice",south:"land"})).toEqual({entries:10,mainland:7,polar:2,islands:1,landPoles:1,major:7});
  expect(coastlineLandmassCounts(rows,{north:"ocean",south:"ocean"}).major).toBe(7);
  expect(coastlineLandmassCounts(rows,{north:"land",south:"land"})).toMatchObject({major:7,landPoles:2});
  expect(landmassRole({...rows[9],properties:[{key:"Landmass type",value:"major continent"}]})).toBe("major");
 });
});
