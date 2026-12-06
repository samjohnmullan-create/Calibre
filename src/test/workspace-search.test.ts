import {describe,it,expect} from "vitest";
import {rankWorldLore,prefixTsQuery} from "@/lib/ek/workspace-search";
import {WORKSPACE_NAV,workspaceMatches,workspaceTarget} from "@/lib/ek/workspace-navigation";
describe("workspace command launcher",()=>{
 it("keeps body-only search results without filtering them by name a second time",()=>{const lore=[{id:"a",name:"Castle",type:"place",summary:"Fortress",tags:[]},{id:"b",name:"Old book",type:"lore",summary:"",tags:[]}];expect(rankWorldLore(lore,"dragon",["b"],x=>x).map(x=>x.id)).toEqual(["b"]);expect(rankWorldLore(lore,"castle",["b"],x=>x)[0].id).toBe("a");});
 it("sanitizes punctuation and bounds full text expressions",()=>{expect(prefixTsQuery("   !!! ")).toBe("");expect(prefixTsQuery("old & dragon!")).toBe("old:* & dragon:*");expect(prefixTsQuery(Array(20).fill("a").join(" ")).split(" & ")).toHaveLength(8);});
 it("searches task descriptions and resolves both studio destinations",()=>{expect(WORKSPACE_NAV.filter(w=>workspaceMatches(w,"audiobook")).map(w=>w.id)).toEqual(["audio"]);expect(workspaceTarget("audio","abc")).toEqual({pathname:"/p/abc/lore",search:"?studio=audio"});expect(workspaceTarget("universe","abc").pathname).toBe("/p/abc/universe");});
});

it("finds the dedicated herbalist and alchemist workspaces",()=>{expect(WORKSPACE_NAV.filter(w=>workspaceMatches(w,"alchemy")).map(w=>w.id)).toContain("alchemist");expect(workspaceTarget("herbalist","abc").search).toBe("?studio=herbalist");expect(workspaceTarget("alchemist","abc").search).toBe("?studio=alchemist");});

it("finds and opens the project media gallery",()=>{expect(WORKSPACE_NAV.filter(w=>workspaceMatches(w,"gallery")).map(w=>w.id)).toContain("media");expect(workspaceTarget("media","abc")).toEqual({pathname:"/p/abc/lore",search:"?studio=media"});});

it("finds and opens World Audit",()=>{expect(WORKSPACE_NAV.filter(w=>workspaceMatches(w,"audit")).map(w=>w.id)).toContain("audit");expect(workspaceTarget("audit","abc")).toEqual({pathname:"/p/abc/lore",search:"?studio=audit"});});
