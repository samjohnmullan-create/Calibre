import {describe,it,expect} from "vitest";
import {makeWorldPlan} from "@/lib/ek/world-plan";
import {terrainJourney} from "@/lib/ek/atlas-terrain-context";
const plan=makeWorldPlan({lowlandM:30,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:"",landmasses:[[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]]},{north:20,south:10},300);
const physical={plan,water:plan,elevation:plan.elevation,latitudes:plan.latitudes,spanKm:300,aspect:1,world:false};
describe("terrain context",()=>{
 it("provides modelled travel estimates only with adequate geographic resolution",()=>{const route=terrainJourney(physical,[.15,.5],[.85,.5],210);expect(route.find(r=>r.method==="foot")?.km).toBeGreaterThan(190);expect(route.find(r=>r.method==="foot")?.days).toBeGreaterThan(6);expect(terrainJourney(physical,[.15,.5],[.151,.5],.3)).toEqual([]);expect(terrainJourney({...physical,spanKm:null},[.15,.5],[.85,.5],210)).toEqual([]);});
 it("does not invent a land route across disconnected islands",()=>{const landmasses=[[[0,0],[.3,0],[.3,1],[0,1]],[[.7,0],[1,0],[1,1],[.7,1]]] as [number,number][][];expect(terrainJourney({...physical,plan:{...plan,landmasses}},[.15,.5],[.85,.5],210)).toEqual([]);});
});

it("uses explicitly saved orbital settings for separate seasonal proposals",()=>{expect(terrainJourney(physical,[.15,.5],[.85,.5],210,9)).toEqual([]);const seasonal={...physical,plan:{...plan,seasonalClimate:{version:1 as const,axialTilt:23.44}}};const r=terrainJourney(seasonal,[.15,.5],[.85,.5],210,9);expect(r.length).toBeGreaterThan(0);expect(r.every(t=>t.phase===9)).toBe(true);expect(terrainJourney(seasonal,[.15,.5],[.85,.5],210,12)).toEqual([]);});
