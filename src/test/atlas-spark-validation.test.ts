import {describe,it,expect} from "vitest";
import {scopedAtlasLore,validatedSparkRoute,mapRequestFits,MAP_REQUEST_LIMIT} from "@/lib/ek/atlas-spark-validation";
import type {Pt} from "@/lib/ek/geometry";
describe("Spark Atlas validation",()=>{
 it("keeps public canonical lore scoped to the map world",()=>{const entry=(id:string,realm_id:string|null,is_secret=false,properties:unknown=[])=>({id,realm_id,is_secret,properties});const rows=[entry("a","annwn"),entry("earth","earth"),entry("shared",null),entry("secret","annwn",true)];expect(scopedAtlasLore(rows,"annwn").map(e=>e.id)).toEqual(["a","shared"]);expect(scopedAtlasLore(rows,null).map(e=>e.id)).toEqual(["shared"]);});
 it("retains every waypoint exactly and refuses missing, reversed or invalid points",()=>{const anchors:Pt[]=[[.1,.2],[.4,.5],[.9,.8]],candidate:Pt[]=[[.101,.2],[.2,.3],[.401,.5],[.7,.6],[.899,.8]];expect(validatedSparkRoute(candidate,anchors)).toEqual([anchors[0],candidate[1],anchors[1],candidate[3],anchors[2]]);expect(validatedSparkRoute([candidate[0],candidate[4]],anchors)).toBeNull();expect(validatedSparkRoute(candidate.slice().reverse(),anchors)).toBeNull();expect(validatedSparkRoute([[.1,.2],[2,.5],[.9,.8]],anchors)).toBeNull();});
 it("bounds multipart requests before starting a paid generation",()=>{const f=new FormData();f.set("brief","hello");f.set("image",new Blob([new Uint8Array(3_000_000)]),"guide.png");expect(mapRequestFits(f)).toBe(true);f.set("image",new Blob([new Uint8Array(MAP_REQUEST_LIMIT)]),"guide.png");expect(mapRequestFits(f)).toBe(false);});
});
