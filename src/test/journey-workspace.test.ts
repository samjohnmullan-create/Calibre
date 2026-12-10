import {describe,it,expect} from "vitest";
import {directMapDistance,journeyDistance,uniqueJourneyPlaces} from "@/lib/ek/journey-workspace";
import {habitatDrafts,areaMatchesHabitat} from "@/lib/ek/lore-drafts";
import type {Pt} from "@/lib/ek/geometry";
describe("journey and habitat workflows",()=>{
 it("never treats world artwork as a flat distance or assumes a missing scale",()=>{expect(directMapDistance([0,0],[1,1],100,1,true)).toBeNull();expect(directMapDistance([0,0],[1,1],null,1,false)).toBeNull();expect(directMapDistance([0,0],[.3,.4],100,1,false)).toBeCloseTo(50);});
 it("matches complete habitat terms without interpreting arbitrary regex",()=>{expect(areaMatchesHabitat("research centre","ocean")).toBe(false);expect(areaMatchesHabitat("blue forest","forest")).toBe(true);expect(areaMatchesHabitat("abc","[")).toBe(false);});
 it("requires individual review of ambiguous habitats and prefers a more specific linked area",()=>{const poly=(s:number):Pt[]=>[[0,0],[s,0],[s,s],[0,s]],e={id:"plant",name:"Moonleaf",type:"flora",properties:[{key:"habitat",value:"Forest"}]};const d=habitatDrafts([e],[{id:"broad",text:"Forest",geometry:poly(1),lore_entry_id:null},{id:"grove",text:"Forest grove",geometry:poly(.2),lore_entry_id:"grove-lore"}],new Set());expect(d[0]?.habitatAreaId).toBe("grove");expect(d[0]?.warning).toBeTruthy();expect(d[0]?.areaId).toBeUndefined();});
});

it("compares direct spherical distance only on a valid complete world format",()=>{expect(journeyDistance([.25,.5],[.5,.5],40000,.5,true)).toBeCloseTo(10000);expect(journeyDistance([.25,.5],[.5,.5],40000,.6,true)).toBeNull();});
it("retains one exact duplicate endpoint and withholds competing locations",()=>{const row={entry:{id:"town",name:"Town"},features:[{kind:"marker",geometry:[[.1,.1]] as Pt[]},{kind:"marker",geometry:[[.1,.1]] as Pt[]}]};expect(uniqueJourneyPlaces([row]).places).toHaveLength(1);expect(uniqueJourneyPlaces([{...row,features:[...row.features,{kind:"marker",geometry:[[.3,.4]]}]}]).ambiguous).toBe(1);});
