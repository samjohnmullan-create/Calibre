import {describe,it,expect} from "vitest";
import type {Feature,LoreEntry} from "@/lib/ek/api";
import {detailContext,detailContextPrompt,detailContextSchema,clipDetailGeometry,localGeography,detailCoastAgreement,detailLandRetention,detailLandSafe,cropDetailPhysical} from "@/lib/ek/atlas-detail-context";
import {rectToAffine,type Pt} from "@/lib/ek/geometry";
import {makeWorldPlan} from "@/lib/ek/world-plan";
const rect={x0:.25,y0:.25,x1:.75,y1:.75},tf=rectToAffine(rect);
describe("registered detail map geometry",()=>{
 it("retains crossing lines without interior vertices and clips both ends",()=>{expect(clipDetailGeometry([[0,.5],[1,.5]],"line",tf)).toEqual([[[0,.5],[1,.5]]]);});
 it("clips a surrounding polygon rather than losing it",()=>{const ring:Pt[]=[[0,0],[1,0],[1,1],[0,1]];const result=clipDetailGeometry(ring,"area",tf);expect(result).toHaveLength(1);expect(new Set(result[0].map(p=>p.join(",")))).toEqual(new Set(["0,0","1,0","1,1","0,1"]));});
 it("does not clamp an outside marker into the crop",()=>{expect(clipDetailGeometry([[.1,.1]],"marker",tf)).toEqual([]);});
 it("crops accepted coastlines, rivers and inherited latitude",()=>{const plan=makeWorldPlan({lowlandM:50,peaks:[],ridges:[],plateaus:[],rivers:[{name:"River",pts:[{x:0,y:.5},{x:1,y:.5}]}],lakes:[],biomes:[],notes:"",landmasses:[[{x:.1,y:.1},{x:.6,y:.1},{x:.6,y:.9},{x:.1,y:.9}]]},{north:90,south:-90},40000);const p={plan,water:plan,elevation:plan.elevation,latitudes:plan.latitudes,spanKm:40000,aspect:2,world:true};const child=cropDetailPhysical(p,rect).plan;expect(child?.rivers[0].pts).toEqual([[0,.5],[1,.5]]);expect(child?.latitudes.north).toBe(45);expect(child?.latitudes.south).toBe(-45);expect(child?.landmasses?.length).toBe(1);expect(localGeography([.59995,.5],p).setting).toBe("coastal");expect(localGeography([.8,.5],p).setting).toBe("offshore");});
 it("reports balanced land/water match and withholds inconclusive comparisons",()=>{expect(detailCoastAgreement(new Uint8Array([1,1,0,0]),new Uint8Array([1,0,0,0]))).toBe(75);expect(detailCoastAgreement(new Uint8Array([1,1]),new Uint8Array([1,1]))).toBeNull();});
});

const place=(id:string,type:string)=>({id,type,name:id,properties:[],summary:"Red sandstone"} as unknown as LoreEntry);
const pin=(id:string)=>({id,lore_entry_id:id,kind:"marker",geometry:[[.33,.71]]} as Feature);
const land={setting:"inland",elevationM:null,latitude:null,meanTemperatureC:null,coastKm:null,riverKm:null,lakeKm:null} as const;
it("keeps the chosen site and town ahead of token clutter in a busy crop",()=>{
 const entries=[...Array.from({length:45},(_,i)=>place(String(i),"character")),{...place("Village","settlement"),properties:[{key:"Population",value:"920"}]},place("Watchtower","landmark")];
 const {context,guides}=detailContext(entries.map(e=>pin(e.id)),entries,entries.at(-1),land,false,"district");
 expect(guides.slice(0,2).map(g=>g.anchor.name)).toEqual(["Watchtower","Village"]);
 expect(context.focus?.code).toBe("A1");
 expect(context.anchors[2].artwork).toBe(false);
 const prompt=detailContextPrompt(detailContextSchema.parse(context));
 expect(prompt).toContain('A2 "Village" (settlement) at 33% across, 71% down');
 expect(prompt).toContain("Red sandstone");
 expect(prompt).toContain("Map scale district");
});
it("draws a placed artefact and excludes secret and draft subjects",()=>{
 const entries=[place("Bell","artefact"),{...place("Hidden","landmark"),is_secret:true},{...place("Future","settlement"),properties:[{key:"_canon_status",value:"draft"}]}] as LoreEntry[];
 const {context}=detailContext(entries.map(e=>pin(e.id)),entries,entries[1],land,false);
 expect(context.focus).toBeUndefined();
 expect(context.anchors.map(a=>[a.name,a.artwork])).toEqual([["Bell",true]]);
});


it("detects land disappearance even when the entire crop is inland",()=>{
 const expected=new Uint8Array(100).fill(1);
 const ocean=new Uint8Array(100);
 expect(detailCoastAgreement(expected,ocean)).toBeNull();
 expect(detailLandRetention(expected,ocean)).toBe(0);
 expect(detailLandSafe(detailLandRetention(expected,ocean))).toBe(false);
 expect(detailLandSafe(detailLandRetention(expected,expected))).toBe(true);
});
