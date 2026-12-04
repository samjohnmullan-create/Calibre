import type { FeatureId } from "./theme";

type WorkspaceRoute = "/p/$projectId" | "/p/$projectId/atlas" | "/p/$projectId/lore" | "/p/$projectId/species" | "/p/$projectId/timeline" | "/p/$projectId/relationships" | "/p/$projectId/write" | "/p/$projectId/explore" | "/p/$projectId/universe";
export type WorkspaceGroup = "Overview" | "Worldbuilding" | "Chronicle" | "Storytelling";
export type WorkspaceId = "home" | "atlas" | "lore" | "species" | "timeline" | "relationships" | "write" | "scenes" | "audio" | "explore" | "universe";
export type WorkspaceItem = { id: WorkspaceId; to: WorkspaceRoute; label: string; group: WorkspaceGroup; feature?: FeatureId; mobile?: boolean };
export const WORKSPACE_NAV: readonly WorkspaceItem[] = [
  { id: "explore", to: "/p/$projectId/explore", label: "Open Worlds", group: "Overview" },
  { id: "home", to: "/p/$projectId", label: "Home", group: "Overview", mobile: true },
  { id: "lore", to: "/p/$projectId/lore", label: "Lore", group: "Worldbuilding", mobile: true },
  { id: "species", to: "/p/$projectId/species", label: "Species", group: "Worldbuilding" },
  { id: "atlas", to: "/p/$projectId/atlas", label: "Atlas", group: "Worldbuilding", feature: "atlas", mobile: true },
  { id: "universe", to: "/p/$projectId/universe", label: "Living Universe", group: "Chronicle" },
  { id: "timeline", to: "/p/$projectId/timeline", label: "Timeline", group: "Chronicle", feature: "timeline" },
  { id: "relationships", to: "/p/$projectId/relationships", label: "Relationships", group: "Chronicle", feature: "relationships" },
  { id: "write", to: "/p/$projectId/write", label: "Write", group: "Storytelling", feature: "write", mobile: true },
  { id: "audio", to: "/p/$projectId/lore", label: "Audio Studio", group: "Storytelling" },
  { id: "scenes", to: "/p/$projectId/lore", label: "Scene Studio", group: "Storytelling" },
];
export const WORKSPACE_GROUPS: readonly WorkspaceGroup[] = ["Overview", "Worldbuilding", "Chronicle", "Storytelling"];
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
  return WORKSPACE_NAV.find(n => {
    if (n.id === "home" || n.id === "scenes" || n.id === "audio") return false;
    const path = n.to.replace("$projectId", projectId);
    return normalized === path || normalized.startsWith(path + "/");
  })?.id;
}
