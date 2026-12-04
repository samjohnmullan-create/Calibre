import { fireEvent,render,screen } from "@testing-library/react";
import { describe,expect,it,vi } from "vitest";
import { AtlasViewBar,GlobeViewShortcuts } from "@/components/ek/atlas/AtlasViewBar";
import { atlasViewFor,atlasViewTarget,TERRAIN_VIEWS,PRIMARY_ATLAS_VIEWS,EXTRA_ATLAS_VIEWS } from "@/lib/ek/atlas-view";

describe("direct Atlas views",()=>{
 it("maps every physical view to the existing physical lens and terrain tools",()=>{
  for(const v of TERRAIN_VIEWS){
   expect(atlasViewTarget(v)).toEqual({lens:"physical",terrain:v,group:"terrain",open:true});
   expect(atlasViewFor("physical",v)).toBe(v);
  }
 });
 it("preserves all non-physical lens identities and does not change terrain state",()=>{
  for(const v of ["all","political","economy","arcana","fog"] as const){
   expect(atlasViewTarget(v)).toEqual({lens:v,terrain:null,group:"select",open:false});
   expect(atlasViewFor(v,"water")).toBe(v);
  }
  expect(new Set([...PRIMARY_ATLAS_VIEWS,...EXTRA_ATLAS_VIEWS]).size).toBe(10);
 });
 it("shows the active physical view and retains visible draft shortcuts",()=>{
  const onChange=vi.fn(),onTools=vi.fn();
  render(<AtlasViewBar current="temperature" onChange={onChange} drafts={{elevation:true,water:true}} toolsOpen={false} onTools={onTools}/>);
  expect(screen.getByRole("button",{name:"Climate"}).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button",{name:"Rivers (unsaved draft)"}));
  expect(onChange).toHaveBeenCalledWith("water");
  expect(screen.getByRole("button",{name:"Elevation (unsaved draft)"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Open terrain tools"}));
  expect(onTools).toHaveBeenCalledTimes(1);
 });
 it("can open elevation, climate or rivers directly from the globe",()=>{
  const onOpen=vi.fn();
  render(<GlobeViewShortcuts onOpen={onOpen}/>);
  fireEvent.click(screen.getByRole("button",{name:"Flat map"}));
  fireEvent.click(screen.getByRole("button",{name:"Elevation"}));
  fireEvent.click(screen.getByRole("button",{name:"Climate"}));
  fireEvent.click(screen.getByRole("button",{name:"Rivers"}));
  expect(onOpen.mock.calls).toEqual([["all"],["elevation"],["temperature"],["water"]]);
 });
});
