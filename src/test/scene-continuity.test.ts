// @vitest-environment node
import {describe,it,expect} from "vitest";
import {emptyScene,newSceneMember,approvedShotImages,resolveContinuity,sceneReferenceCount,continuityChanges,continuityDirection,storyboardHtml,sceneReferenceDirection} from "@/lib/ek/scene-studio";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",c="33333333-3333-4333-8333-333333333333";
const prior={...emptyScene(),cast:[newSceneMember(a,0)]};
const shot={id:b,name:"<script>alert(1)</script>",plan:prior};
const image={id:c,storage_path:"w/gallery/e/scene-x.jpg",caption:"Scene Studio · Concept art · 1 cast members · Shot "+b,created_at:"2026-01-01",project_id:"w",lore_entry_id:"e"};
const plan={...prior,weather:"Fog" as const,continuity:{shotId:b,imageId:c,mode:"alternate angle" as const,notes:"Keep the arches"}};
describe("scene continuity",()=>{
 it("requires an approved same-entry image and reserves a slot",()=>{expect(sceneReferenceCount(plan)).toBe(2);expect(resolveContinuity(plan,[shot],[image],"w","e")?.image.id).toBe(c);expect(()=>resolveContinuity(plan,[shot],[{...image,lore_entry_id:"other"}],"w","e")).toThrow();expect(()=>resolveContinuity(plan,[shot],[{...image,caption:"Unapproved"}],"w","e")).toThrow();});
 it("reports changes without replacing current scene settings",()=>{expect(continuityChanges(prior,plan)).toContain("Environment / lighting");expect(continuityDirection(plan,prior)).toContain("Current explicit settings");expect(continuityDirection(plan,prior)).toContain("new camera view");});
 it("keeps continuity separate from cast identity",()=>{expect(sceneReferenceDirection([{path:"x",label:"Prior",kind:"scene-continuity"}])).toContain("continuity only");});
 it("exports escaped storyboard text and only inline image data",()=>{const html=storyboardHtml([shot],{[b]:"javascript:alert(1)"},{[a]:"<Hero>"});expect(html).not.toContain("<script>");expect(html).not.toContain("javascript:");expect(html).toContain("&lt;Hero&gt;");expect(approvedShotImages([image],b)).toEqual([image]);});
});
