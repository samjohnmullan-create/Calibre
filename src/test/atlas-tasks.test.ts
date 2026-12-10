import {describe,it,expect} from "vitest";
import {availableAtlasTasks,atlasSetupStatus,ATLAS_TASKS} from "@/lib/ek/atlas-tasks";
describe("Atlas task workflow",()=>{
 it("keeps author tasks and globe tasks discoverable only in the appropriate context",()=>{const author=availableAtlasTasks(true,true).flatMap(g=>g.tasks);expect(author.length).toBe(ATLAS_TASKS.flatMap(g=>g.tasks).length);const reader=availableAtlasTasks(false,false).flatMap(g=>g.tasks);expect(reader.some(t=>t.editor||t.world)).toBe(false);expect(reader.find(t=>t.id==="journey")?.action).toEqual({kind:"survey",tab:"journey"});});
 it("searches by actual task purpose",()=>expect(availableAtlasTasks(true,false,"watersheds").flatMap(g=>g.tasks).map(t=>t.id)).toEqual(["planning"]));
 it("does not mark stale terrain or unknown latitude as accepted",()=>{const rows=atlasSetupStatus({scale:null,latitudeKnown:false,terrainKnown:true,loading:false,error:false,stale:true,drafts:{water:true,elevation:false},nested:true,calibrated:false});expect(rows.map(r=>[r.id,r.status])).toEqual([["scale","missing"],["position","review"],["latitude","missing"],["terrain","review"],["drafts","review"]]);});
});

it("shows only supplementary actions by default while search still finds every available tool",()=>{const flat=availableAtlasTasks(true,true,"","flat").flatMap(g=>g.tasks);expect(flat.some(t=>t.id==="setup")).toBe(true);expect(flat.some(t=>t.id==="place"||t.id==="globe"||t.id==="elevation")).toBe(false);expect(availableAtlasTasks(true,true,"elevation","flat").flatMap(g=>g.tasks).some(t=>t.id==="elevation")).toBe(true);const globe=availableAtlasTasks(false,false,"","globe").flatMap(g=>g.tasks);expect(globe.some(t=>t.id==="journey"||t.id==="find")).toBe(false);expect(globe.some(t=>t.id==="trade")).toBe(true);});
