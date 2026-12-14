/** Presentation-only pages for the canonical lore editor. Page changes never save or create lore. */
export const LORE_WORKSPACE_PAGES = [
  { id: "overview", label: "Overview", description: "Start with the name, summary and main story." },
  { id: "details", label: "Details", description: "Build the facts and specialist details that matter to this entry." },
  { id: "mind", label: "Mind & voice", description: "Develop personality, memories, knowledge and voice." },
  { id: "connections", label: "Connections", description: "Connect this entry to the people, places and lore around it." },
  { id: "history", label: "History", description: "Review dates, events, appearances and saved revisions." },
  { id: "wardrobe", label: "Wardrobe", description: "Design clothing, build outfits and manage the wardrobe figure." },
  { id: "artwork", label: "Artwork & media", description: "Create artwork and references, then manage saved media." },
] as const;

export type LoreWorkspacePageId = typeof LORE_WORKSPACE_PAGES[number]["id"];
export type LoreWorkspacePage = typeof LORE_WORKSPACE_PAGES[number];

/** Keep existing section IDs stable: Spark actions and links use these same anchors. */
export const LORE_SECTION_PAGES: Readonly<Record<string, LoreWorkspacePageId>> = {
  "entry-basics": "overview",
  "entry-organisation": "overview",
  "story": "overview",
  "entry-tags": "overview",

  "details": "details",
  "attributes": "details",
  "own-fields": "details",
  "deep-dive": "details",
  "species-editor": "details",
  "species-inheritance": "details",
  "species-lineage": "details",
  "body-form": "details",
  "physical-attributes": "details",
  "appearance-notes": "details",
  "anatomical-markings": "details",
  "visual-dna": "details",
  "language-forge": "details",
  "herbalist": "details",
  "alchemist": "details",
  "faith-forge": "details",
  "specimen-catalogue": "details",
  "creature-materials": "details",
  "artisan-forge": "details",
  "commerce-forge": "details",
  "resources": "details",
  "wardrobe-asset": "details",

  "character-personality": "mind",
  "character-memories": "mind",
  "character-knowledge": "mind",
  "character-voice": "mind",
  "character-conversation": "mind",

  "linked-lore": "connections",
  "connections": "connections",
  "family-lineage": "connections",
  "create-offspring": "connections",
  "cultural-dossier": "connections",
  "ecology-forge": "connections",
  "atlas-facts": "connections",

  "active-period": "history",
  "character-life-timeline": "history",
  "character-evolution": "history",
  "event-impact": "history",
  "appears": "history",
  "revisions": "history",

  "wardrobe-design": "wardrobe",
  "smart-wardrobe": "wardrobe",
  "figure-wardrobe": "wardrobe",

  "cover-artwork": "artwork",
  "reader-artwork": "artwork",
  "identity": "artwork",
  "gallery": "artwork",
  "generation-intelligence": "artwork",
  "generation-profile": "artwork",
  "heraldry": "artwork",
  "map-token": "artwork",
  "scene-studio": "artwork",
  "music-forge": "artwork",
  "sound-forge": "artwork",
};

export function lorePageForSection(sectionId: string): LoreWorkspacePageId | null {
  return Object.hasOwn(LORE_SECTION_PAGES, sectionId) ? LORE_SECTION_PAGES[sectionId] : null;
}

/** Use the rendered section list, so read mode and each lore type expose only their available pages. */
export function loreWorkspacePages(sectionIds: readonly string[]): LoreWorkspacePage[] {
  const available = new Set<LoreWorkspacePageId>(["overview"]);
  for (const sectionId of sectionIds) {
    const page = lorePageForSection(sectionId);
    if (page) available.add(page);
  }
  return LORE_WORKSPACE_PAGES.filter(page => available.has(page.id));
}

/** A type or read-mode change can remove a page. Resolve it without mutating or resetting the draft. */
export function resolveLoreWorkspacePage(requested: string, pages: readonly LoreWorkspacePage[]): LoreWorkspacePage {
  return pages.find(page => page.id === requested) ?? pages.find(page => page.id === "overview") ?? pages[0] ?? LORE_WORKSPACE_PAGES[0];
}

export function adjacentLoreWorkspacePages(requested: string, pages: readonly LoreWorkspacePage[]) {
  const current = resolveLoreWorkspacePage(requested, pages);
  const index = pages.findIndex(page => page.id === current.id);
  return {
    current,
    previous: index > 0 ? pages[index - 1] : null,
    next: index >= 0 && index + 1 < pages.length ? pages[index + 1] : null,
  };
}
