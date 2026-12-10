import {describe,it,expect} from "vitest";
import {appendVisual,activeVisual,displayArtworkPath,selectVisual} from "@/lib/ek/atlas-visual-revisions";
const p="00000000-0000-4000-8000-000000000001",m="00000000-0000-4000-8000-000000000002",id="00000000-0000-4000-8000-000000000003";
const map={id:m,project_id:p,image_path:p+"/maps/"+m+"/v1.webp",width:4096,height:2048,visual_artwork:null};
const revision={id,path:p+"/maps/"+m+"/visual-"+id+".webp",createdAt:"2026-12-10T00:00:00.000Z",kind:"blend" as const,width:4096,height:2048,children:[]};
describe("visual-only parent artwork",()=>{
 it("keeps the original physical reference and restores old visual revisions",()=>{const h=appendVisual(map,revision),next={...map,visual_artwork:h};expect(displayArtworkPath(next)).toBe(revision.path);expect(next.image_path).toBe(map.image_path);expect(displayArtworkPath({...next,visual_artwork:selectVisual(next,null)})).toBe(map.image_path);expect(activeVisual({...next,image_path:"replacement"})).toBeNull();});
 it("rejects foreign paths, bad aspect, missing basis and stale histories",()=>{expect(()=>appendVisual(map,{...revision,path:"other/project.png"})).toThrow();expect(()=>appendVisual(map,{...revision,height:4096})).toThrow();expect(()=>appendVisual({...map,image_path:null},revision)).toThrow();expect(()=>appendVisual({...map,visual_artwork:appendVisual(map,revision),image_path:"new"} as any,revision)).toThrow();});
});
