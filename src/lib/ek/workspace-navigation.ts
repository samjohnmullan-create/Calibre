import type { FeatureId } from "./theme";

type WorkspaceRoute = "/p/$projectId" | "/p/$projectId/atlas" | "/p/$projectId/lore" | "/p/$projectId/species" | "/p/$projectId/timeline" | "/p/$projectId/relationships" | "/p/$projectId/write" | "/p/$projectId/explore" | "/p/$projectId/universe";
export type WorkspaceGroup = "Overview" | "Worldbuilding" | "Living Atlas" | "Natural Forge" | "World Connections" | "Creative Studio" | "Publishing";
export type WorkspaceId = "home" | "atlas" | "lore" | "species" | "herbalist" | "alchemist" | "timeline" | "relationships" | "write" | "scenes" | "audio" | "media" | "audit" | "explore" | "universe";
export type WorkspaceItem = { id: WorkspaceId; to: WorkspaceRoute; label: string; group: WorkspaceGroup; feature?: FeatureId; mobile?: boolean };
export const WORKSPACE_NAV: readonly WorkspaceItem[] = [
  { id: "home", to: "/p/$projectId", label: "Home", group: "Overview", mobile: true },
  { id: "lore", to: "/p/$projectId/lore", label: "Lore", group: "Worldbuilding", mobile: true },
  { id: "species", to: "/p/$projectId/species", label: "Species", group: "Worldbuilding" },
  { id: "herbalist", to: "/p/$projectId/lore", label: "Herbalist", group: "Natural Forge" },
  { id: "alchemist", to: "/p/$projectId/lore", label: "Alchemist", group: "Natural Forge" },
  { id: "atlas", to: "/p/$projectId/atlas", label: "Atlas", group: "Living Atlas", feature: "atlas", mobile: true },
  { id: "universe", to: "/p/$projectId/universe", label: "Living Universe", group: "World Connections" },
  { id: "timeline", to: "/p/$projectId/timeline", label: "Timeline", group: "World Connections", feature: "timeline" },
  { id: "relationships", to: "/p/$projectId/relationships", label: "Relationships", group: "World Connections", feature: "relationships" },
  { id: "audit", to: "/p/$projectId/lore", label: "World Audit", group: "World Connections" },
  { id: "write", to: "/p/$projectId/write", label: "Writing Studio", group: "Creative Studio", feature: "write", mobile: true },
  { id: "audio", to: "/p/$projectId/lore", label: "Audio Studio", group: "Creative Studio" },
  { id: "media", to: "/p/$projectId/lore", label: "Media Gallery", group: "Creative Studio" },
  { id: "scenes", to: "/p/$projectId/lore", label: "Scene Studio", group: "Creative Studio" },
  { id: "explore", to: "/p/$projectId/explore", label: "Open Worlds", group: "Publishing", feature: "explore" },
];
export const WORKSPACE_GROUPS: readonly WorkspaceGroup[] = ["Overview", "Worldbuilding", "Living Atlas", "Natural Forge", "Creative Studio", "World Connections", "Publishing"];
export function workspaceNavigation(features?: Partial<Record<FeatureId, boolean>>) {
  const visible = WORKSPACE_NAV.filter(n => !n.feature || features?.[n.feature] !== false);
  const mobileOrder: WorkspaceId[] = ["home", "atlas", "lore", "write"];
  const tabs = mobileOrder.flatMap(id => visible.filter(n => n.id === id));
  return { visible, tabs, more: visible.filter(n => !n.mobile) };
}
export function activeWorkspace(projectId: string, pathname: string, search = ""): WorkspaceId | undefined {
  const normalized = pathname.replace(/\/+$/, "");
  const root = "/p/" + projectId;
  if (normalized === root) return "home";
  if (normalized === root + "/lore" && new URLSearchParams(search).get("studio") === "scenes") return "scenes";
  if (normalized === root + "/lore" && new URLSearchParams(search).get("studio") === "audio") return "audio";
  if (normalized === root + "/lore" && new URLSearchParams(search).get("studio") === "media") return "media";
  if (normalized === root + "/lore" && new URLSearchParams(search).get("studio") === "audit") return "audit";
  if (normalized === root + "/lore" && new URLSearchParams(search).get("studio") === "herbalist") return "herbalist";
  if (normalized === root + "/lore" && new URLSearchParams(search).get("studio") === "alchemist") return "alchemist";
  return WORKSPACE_NAV.find(n => {
    if (n.id === "home" || n.id === "scenes" || n.id === "audio" || n.id === "media" || n.id === "audit" || n.id === "herbalist" || n.id === "alchemist") return false;
    const path = n.to.replace("$projectId", projectId);
    return normalized === path || normalized.startsWith(path + "/");
  })?.id;
}

/** One registry for the navigation, dashboard and command launcher. */
export const WORKSPACE_DESCRIPTIONS: Record<WorkspaceId,{description:string;keywords:string}> = {
 home:{description:"Continue work and capture new ideas",keywords:"dashboard recent project"},
 lore:{description:"People, places, factions, facts and reference material",keywords:"encyclopedia codex entries characters items magic"},
 species:{description:"Species, races, anatomy and inheritance",keywords:"creatures biology bestiary races"},
 herbalist:{description:"Botanical catalogue, plant lore and linked preparations",keywords:"herb herbs flora botany plants medicinal fictional ingredients"},
 alchemist:{description:"Fictional potions, elixirs, ingredients and magical effects",keywords:"alchemy potion brewing fantasy preparations reagent"},
 atlas:{description:"Explore maps, globe, terrain and geographical planning",keywords:"map geography climate rivers globe cartography"},
 timeline:{description:"Historical events, calendars and eras",keywords:"dates calendar chronicle history"},
 relationships:{description:"Connections, families and faction networks",keywords:"links lineage family tree network"},
 universe:{description:"Simulate possible futures and branch alternate histories",keywords:"simulation scenario population future time"},
 write:{description:"Books, outlines, chapters and writing tools",keywords:"manuscript novel writing plot mind dump"},
 scenes:{description:"Direct scenes and illustrated storyboards",keywords:"scene composition film illustration storyboards"},
 audio:{description:"Instruments, music, voices and narration",keywords:"sound music song instruments speech audiobook voice"},
 audit:{description:"Check continuity, project-wide conflicts, missing information and canon",keywords:"spark world audit contradictions consistency chronology conflicts continuity integrity review logic"},
 media:{description:"Browse and reuse saved project artwork, maps and recordings",keywords:"gallery media assets images photos pictures video illustrations recordings favourites"},
 explore:{description:"Curate and publish a reader edition",keywords:"share publish public reader invitation discovery"}
};
export function workspaceMatches(item:WorkspaceItem,query:string){
 const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
 const meta=WORKSPACE_DESCRIPTIONS[item.id],hay=[item.label,item.group,meta.description,meta.keywords].join(" ").toLowerCase();
 return words.every(word=>hay.includes(word));
}
export function workspaceTarget(id:WorkspaceId,projectId:string){
 const item=WORKSPACE_NAV.find(x=>x.id===id)!;
 return {pathname:item.to.replace("$projectId",projectId),search:["audio","scenes","herbalist","alchemist","media","audit"].includes(id)?"?studio="+id:""};
}

export function workspaceGroupOpen(group:WorkspaceGroup,collapsed:readonly WorkspaceGroup[],active?:WorkspaceId){return group==="Overview"||!collapsed.includes(group)||WORKSPACE_NAV.some(n=>n.group===group&&n.id===active);}
