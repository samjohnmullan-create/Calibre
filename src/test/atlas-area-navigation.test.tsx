import {describe,it,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {atlasAreas,areasAt,doubleTapArea,preferredAreaMap} from "@/lib/ek/atlas-area-navigation";
import {AtlasAreaCard,AtlasAreaList} from "@/components/ek/atlas/AtlasAreaNavigator";
import {AtlasZoneComposer,availableZoneKinds,newZoneDraft} from "@/components/ek/atlas/AtlasZoneComposer";
import type {Feature,MapRow} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
import type {RenderTarget} from "@/lib/ek/atlas-render-hierarchy";
afterEach(cleanup);
const project="p",realm="r";
const parent={id:"p-map",project_id:project,realm_id:realm,width:4000,height:2000,span_km:1000,style_ref:"builtin:satellite",scale:"continent"} as MapRow;
const outer:Pt[]=[[.1,.1],[.8,.1],[.8,.8],[.1,.8]],inner:Pt[]=[[.3,.3],[.5,.3],[.5,.5],[.3,.5]];
const f=(id:string,geometry:Pt[],kind:Feature["kind"]="area")=>({id,kind,map_id:parent.id,project_id:project,lore_entry_id:id,geometry,style:{},valid_from:null,valid_to:null,is_secret:false}) as Feature;
const child=(id:string,ring:Pt[],style="builtin:satellite",patch:Partial<MapRow>={})=>({...parent,id,name:id,parent_map_id:parent.id,lore_entry_id:id,image_path:id+".webp",coverage:ring,transform:[.2,0,.3,0,.2,.3],calibration_status:"calibrated",style_ref:style,scale:"region",...patch}) as MapRow;
const t=(id:string,maps:MapRow[]=[],name=id):RenderTarget=>({id,entryId:id,name,scale:"region",maps,rect:{x0:.1,y0:.1,x1:.8,y1:.8}});
describe("map-first area navigation",()=>{
 it("matches the real outline, not the padded render crop, and sorts overlapping areas",()=>{
  const options=atlasAreas(parent,[t("country"),t("region")],[f("country",outer),f("region",inner)],[],true);
  expect(areasAt(options,[.4,.4],new Set()).map(a=>a.name)).toEqual(["region","country"]);
  expect(areasAt(options,[.2,.2],new Set()).map(a=>a.name)).toEqual(["country"]);
  expect(areasAt(options,[.05,.05],new Set())).toEqual([]);
  // Render frame includes points outside the triangle, but selection must not.
  const triangle:Pt[]=[[.1,.1],[.7,.1],[.1,.7]];
  expect(areasAt(atlasAreas(parent,[t("tri")],[f("tri",triangle)],[],true),[.6,.6],new Set())).toEqual([]);
 });
 it("keeps hidden or stale features out of map hits, allows navigating a child without its source outline",()=>{
  const c=child("render",inner);
  const options=atlasAreas(parent,[t("hidden"),t("old")],[{...f("old",outer),valid_to:5}],[c,child("different",outer,undefined,{realm_id:"other"})],true);
  expect(options.map(a=>a.name)).toEqual(["render"]);
  expect(areasAt(options,[.4,.4],new Set())[0].maps).toEqual([c]);
  expect(atlasAreas(parent,[],[],[c],false)).toHaveLength(1);
  expect(areasAt(atlasAreas(parent,[],[],[c],false),[.4,.4],new Set())).toEqual([]);
 });
 it("targets town marker taps, prefers same-style artwork and avoids arbitrary double-tap matches",()=>{
  const a=child("region",inner),b=child("region-v2",inner,"builtin:parchment",{lore_entry_id:"region"});
  const targets=[t("region",[b,a]),{...t("town"),scale:"settlement"}];
  const areas=atlasAreas(parent,targets,[f("region",outer),f("town",[[.4,.4]],"marker")],[a,b],true);
  const hits=areasAt(areas,[.4,.4],new Set(["town"]));
  expect(hits[0].name).toBe("town");
  expect(doubleTapArea(hits,null,parent)).toBeUndefined();
  expect(doubleTapArea(hits,"target:region",parent)?.id).toBe("region");
  expect(preferredAreaMap(hits[1],parent)?.id).toBe("region");
 });
 it("offers a direct render action for a selected island with no child",()=>{
  const area=atlasAreas(parent,[t("island",[],"Tiny Isle")],[f("island",inner)],[],true)[0],onRender=vi.fn();
  render(<AtlasAreaCard area={area} choices={[area]} parent={parent} spanKm={1000} canRender onRender={onRender} onSelect={vi.fn()} onClose={vi.fn()} onOpen={vi.fn()}/>);
  expect(screen.getByText("Tiny Isle")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Render area"}));
  expect(onRender).toHaveBeenCalledWith(area);
 });
 it("opens, refreshes, and blends the specific existing child without another render",()=>{
  const c=child("child",inner),area=atlasAreas(parent,[t("child",[c])],[f("child",inner)],[c],true)[0],onOpen=vi.fn(),onBlend=vi.fn(),onRender=vi.fn();
  render(<AtlasAreaCard area={area} choices={[area]} parent={parent} canRender onRender={onRender} onSelect={vi.fn()} onClose={vi.fn()} onOpen={onOpen} onBlend={onBlend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Open map"}));fireEvent.click(screen.getByRole("button",{name:"Update render"}));fireEvent.click(screen.getByRole("button",{name:"Blend into parent"}));
  expect(onOpen.mock.calls).toEqual([[c],[c,true]]);expect(onBlend).toHaveBeenCalledWith(c);expect(onRender).not.toHaveBeenCalled();
 });
 it("finds a very small island by name without needing a precise map tap",()=>{
  const areas=atlasAreas(parent,[t("a",[],"Little Island"),t("b",[],"Other region")],[f("a",inner),f("b",outer)],[],true),select=vi.fn();
  render(<AtlasAreaList areas={areas} parent={parent} onSelect={select}/>);
  fireEvent.change(screen.getByLabelText("Find map area"),{target:{value:"little"}});
  expect(screen.queryByText("Other region")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Little Island/}));expect(select).toHaveBeenCalledWith(areas[0]);
 });
 it("selects named regions before rendering and keeps custom cropping opt-in",()=>{
  const state={...parent,name:"Linus",scale:"province"};
  const areas=atlasAreas(state,[t("r1",[],"Region 1"),t("r2",[],"Region 2")],[f("r1",outer),f("r2",inner)],[],true);
  const select=vi.fn(),custom=vi.fn(),current=vi.fn();
  render(<AtlasAreaList areas={areas} parent={state} onSelect={select} onCustom={custom} onCurrent={current}/>);
  fireEvent.click(screen.getByRole("button",{name:/Region 2/}));
  expect(select).toHaveBeenCalledWith(areas.find(a=>a.name==="Region 2"));
  expect(custom).not.toHaveBeenCalled();
  expect(current).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Select custom area"}));
  expect(custom).toHaveBeenCalledOnce();
 });
 it("links existing physical lore to a drawn outline without resetting the geometry",()=>{
  const change=vi.fn(),draft={...newZoneDraft(),kind:"custom" as const,shape:"rectangle" as const,points:inner};
  render(<AtlasZoneComposer draft={draft} scale="region" span={10} towns={[]} loreChoices={[{id:"forest",name:"Ancient forest",type:"biome"},{id:"hero",name:"Hero",type:"character"}]} valid={true} busy={false} error="" onChange={change} onReset={vi.fn()} onClose={vi.fn()} onSave={vi.fn()}/>);
  fireEvent.click(screen.getByRole("button",{name:"Use existing lore"}));
  expect(screen.queryByRole("button",{name:/Hero/})).toBeNull();
  fireEvent.change(screen.getByLabelText("Search placement lore"),{target:{value:"forest"}});
  fireEvent.click(screen.getByRole("button",{name:/Ancient forest/}));expect(change).toHaveBeenCalledWith({loreId:"forest"});
  fireEvent.change(screen.getByLabelText("Zone-specific render instructions"),{target:{value:"Dense redwoods"}});
  expect(change).toHaveBeenLastCalledWith({brief:"Dense redwoods"});
 });
 it("keeps tree zones available at all scales but limits individual structures to local maps",()=>{
  expect(availableZoneKinds("continent",2000)).toContain("trees");
  expect(availableZoneKinds("continent",2000)).not.toContain("structures");
  expect(availableZoneKinds("continent",2)).toContain("structures");
  expect(availableZoneKinds("settlement",2)).toContain("trees");
  for(const scale of ["continent","country","province","region","area","settlement"]){
    expect(availableZoneKinds(scale,10)).toEqual(expect.arrayContaining(["land","shelf","ocean"]));
  }
  const save=vi.fn(),change=vi.fn();
  render(<AtlasZoneComposer draft={newZoneDraft()} scale="region" span={10} towns={[]} valid={true} busy={false} error="" onChange={change} onReset={vi.fn()} onClose={vi.fn()} onSave={save}/>);
  expect(screen.getByLabelText("Zone-specific render instructions")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Brush preset"),{target:{value:"coral-reef"}});
  expect(change).toHaveBeenCalledWith(expect.objectContaining({kind:"reef",shape:"brush",brief:expect.stringContaining("Coral reef"),density:80,feather:30,points:[],strokes:[]}));
  fireEvent.change(screen.getByLabelText("Brush preset"),{target:{value:"mystical-forest"}});
  expect(change).toHaveBeenCalledWith(expect.objectContaining({kind:"fantasy",shape:"brush",brief:expect.stringContaining("Mystical forest")}));

  expect(screen.getByLabelText("Drawing tool")).toBeTruthy();
  expect(screen.getByLabelText("Zone brush size")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Instructions & settings"}));
  fireEvent.change(screen.getByLabelText("Zone-specific render instructions"),{target:{value:"Ancient grove"}});
  expect(change).toHaveBeenCalledWith({brief:"Ancient grove"});
  fireEvent.click(screen.getByRole("button",{name:"Save & render"}));expect(save).toHaveBeenCalledWith(true);
 });
});
