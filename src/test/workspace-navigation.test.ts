import { describe, expect, it } from "vitest";
import { activeWorkspace, workspaceNavigation, WORKSPACE_NAV, workspaceGroupOpen } from "@/lib/ek/workspace-navigation";

describe("workspace navigation", () => {
  it("uses one registry without duplicate ids or unreachable visible destinations", () => {
    const { visible, tabs, more } = workspaceNavigation();
    expect(new Set(WORKSPACE_NAV.map(n => n.id)).size).toBe(WORKSPACE_NAV.length);
    expect([...tabs, ...more].map(n => n.id).sort()).toEqual(visible.map(n => n.id).sort());
    expect(tabs.map(n => n.id)).toEqual(["home","atlas","lore","write"]);
  });
  it("honors disabled features without filling mobile tabs with unrelated workspaces", () => {
    const { visible, tabs, more } = workspaceNavigation({ atlas: false, write: false, timeline: false, relationships: false });
    expect(tabs.map(n => n.id)).toEqual(["home","lore"]);
    expect(more.map(n => n.id)).toEqual(["species","herbalist","alchemist","universe","audit","audio","media","scenes","explore"]);
    expect(visible).toHaveLength(11);
  });
  it("distinguishes lore and scenes, including trailing slashes and nested entries", () => {
    expect(activeWorkspace("abc", "/p/abc/lore/", "?studio=audio")).toBe("audio");
    expect(activeWorkspace("abc", "/p/abc/lore/entry-1", "?studio=audio")).toBe("lore");
    expect(activeWorkspace("abc", "/p/abc/lore/", "?studio=scenes")).toBe("scenes");
    expect(activeWorkspace("abc", "/p/abc/lore", "?tag=animals")).toBe("lore");
    expect(activeWorkspace("abc", "/p/abc/lore/entry-1", "?studio=scenes")).toBe("lore");
  });
  it("matches only actual workspace paths", () => {
    expect(activeWorkspace("abc", "/p/abc/")).toBe("home");
    expect(activeWorkspace("abc", "/p/abc/atlas/map-1")).toBe("atlas");
    expect(activeWorkspace("abc", "/p/abc/atlas-other")).toBeUndefined();
    expect(activeWorkspace("abc", "/p/abcd/lore")).toBeUndefined();
    expect(activeWorkspace("abc", "/p/abc/settings")).toBeUndefined();
  });
});

it("respects the publishing feature toggle",()=>{expect(workspaceNavigation({explore:false}).visible.some(w=>w.id==="explore")).toBe(false);});

it("exposes natural forge studios without changing mobile primary tabs",()=>{expect(activeWorkspace("abc","/p/abc/lore","?studio=herbalist")).toBe("herbalist");expect(activeWorkspace("abc","/p/abc/lore/entry","?studio=alchemist")).toBe("lore");expect(workspaceNavigation().more.map(n=>n.id)).toEqual(expect.arrayContaining(["herbalist","alchemist"]));});

it("keeps specialist tools together and active groups visible",()=>{expect(WORKSPACE_NAV.filter(n=>n.group==="Natural Forge").map(n=>n.id)).toEqual(["herbalist","alchemist"]);expect(workspaceGroupOpen("Natural Forge",["Natural Forge"],"herbalist")).toBe(true);expect(workspaceGroupOpen("Natural Forge",["Natural Forge"],"atlas")).toBe(false);});

it("exposes Media Gallery without changing primary mobile tabs",()=>{expect(activeWorkspace("abc","/p/abc/lore","?studio=media")).toBe("media");expect(activeWorkspace("abc","/p/abc/lore/entry","?studio=media")).toBe("lore");expect(workspaceNavigation().more.map(n=>n.id)).toContain("media");});

it("opens the project audit without changing primary mobile tabs",()=>{expect(activeWorkspace("abc","/p/abc/lore","?studio=audit")).toBe("audit");expect(activeWorkspace("abc","/p/abc/lore/entry","?studio=audit")).toBe("lore");expect(workspaceNavigation().more.map(n=>n.id)).toContain("audit");});
