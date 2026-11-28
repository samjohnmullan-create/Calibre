import { isSparkMode, type SparkMode } from "./spark-modes";
/** Appearance + workspace preferences. Stored as JSON in the user's profile (profiles.theme), cached locally for instant paint. */
import { parseChecklist, type ChecklistPrefs } from "./guide";
import { parseMapView, type MapViewPrefs } from "./map-view";
export type Mode = "dark" | "light";
export type ThemeId = "hearth" | "hoard" | "void" | "ink" | "arcana" | "sage";
export type Intent = "writer" | "gm" | "scifi" | "world";
export type FeatureId = "atlas" | "timeline" | "relationships" | "write" | "explore" | "spark";

export interface ThemeDef {
  id: ThemeId; name: string; audience: string; feel: "Animated" | "Textured" | "Clean";
  fonts: string; swatches: [string, string, string, string];
}
export const THEMES: ThemeDef[] = [
  { id: "hearth", name: "Basalt & Magma", audience: "Worldbuilders", feel: "Animated", fonts: "Instrument Serif · Work Sans", swatches: ["#111418", "#1c2128", "#f16f70", "#bd303d"] },
  { id: "hoard", name: "Leather & Brass", audience: "D&D & game masters", feel: "Textured", fonts: "Cinzel · EB Garamond", swatches: ["#1c140e", "#281e15", "#d4af37", "#8a2a1e"] },
  { id: "void", name: "Granite & Glass", audience: "Sci‑fi & architects", feel: "Textured", fonts: "Space Grotesk · JetBrains Mono", swatches: ["#151921", "#222834", "#38bdf8", "#94a3b8"] },
  { id: "ink", name: "Paper & Ink", audience: "Novelists & writers", feel: "Textured", fonts: "Newsreader · Plus Jakarta Sans", swatches: ["#fbf8f2", "#1a1816", "#6d4327", "#e7e1d8"] },
  { id: "arcana", name: "Velvet & Obsidian", audience: "Mythic & high fantasy", feel: "Textured", fonts: "Cormorant Garamond · Manrope", swatches: ["#100b18", "#211532", "#e2b855", "#a78bfa"] },
  { id: "sage", name: "Marble & Quicksilver", audience: "Classical & calm", feel: "Clean", fonts: "Fraunces · DM Sans", swatches: ["#141416", "#2a2b30", "#e2e8f0", "#b8a07a"] },
];

export const FEATURES: { id: FeatureId; label: string; hint: string }[] = [
  { id: "atlas", label: "Atlas & maps", hint: "Imported maps, layers, regions and distances" },
  { id: "timeline", label: "Timeline & calendars", hint: "Eras, custom calendars and history" },
  { id: "relationships", label: "Relationships", hint: "Character, faction and family links" },
  { id: "write", label: "Writing studio", hint: "Chapters and drafts" },
  { id: "explore", label: "Explore mode", hint: "Read and present your world" },
  { id: "spark", label: "Spark AI", hint: "AI suggestions, maps, banners and figures" },
];
const ALL: Record<FeatureId, boolean> = { atlas: true, timeline: true, relationships: true, write: true, explore: true, spark: true };

export const PROJECT_STARTS = [
  { key: "world", label: "A fictional world", outline: "Places, peoples, cultures and lore, with maps, history, relationships and space to write your stories.", intent: "world" },
  { key: "novel", label: "A novel or story", outline: "Characters, plot and setting, with chapter drafts, a story timeline and relationship webs. Maps are optional.", intent: "writer" },
  { key: "rpg", label: "An RPG campaign", outline: "Campaign lore, characters and factions, with interactive maps, history and a reading view. Chapter writing is optional.", intent: "gm" },
  { key: "universe", label: "A fictional universe", outline: "Connected worlds, civilisations and technologies, with an atlas, long histories, relationships and story drafts.", intent: "scifi" },
  { key: "custom", label: "Something else", outline: "An open collection of lore and ideas. Choose any combination of maps, history, relationships and writing.", intent: "world" },
] as const;

export function toggleFeature(features: Record<FeatureId, boolean>, id: FeatureId, enabled: boolean) {
  return { ...features, [id]: enabled };
}

export const INTENTS: { id: Intent; label: string; blurb: string; theme: ThemeId; features: Record<FeatureId, boolean> }[] = [
  { id: "writer", label: "Story & novel writing", blurb: "A clean, distraction‑free space for prose, characters and plot.", theme: "ink", features: { ...ALL, atlas: false, relationships: true, timeline: true } },
  { id: "gm", label: "Game master & TTRPG", blurb: "Atmospheric maps, factions and campaign lore at the table.", theme: "hoard", features: { ...ALL, write: false } },
  { id: "scifi", label: "Sci‑fi & future worlds", blurb: "Systems, tech, civilisations and star‑spanning timelines.", theme: "void", features: { ...ALL } },
  { id: "world", label: "Grand worldbuilding", blurb: "Everything switched on — lore, atlas, history and story.", theme: "hearth", features: { ...ALL } },
];

export interface Prefs { theme: ThemeId; mode: Mode; intent: Intent | null; features: Record<FeatureId, boolean>; checklist?: ChecklistPrefs; mapView?: MapViewPrefs; sparkMode?: SparkMode; packsOpen?: Record<string, boolean> }
export const DEFAULT_PREFS: Prefs = { theme: "hearth", mode: "dark", intent: null, features: { ...ALL } };

/** Which lore detail boxes this person keeps open or folded; anything malformed is dropped. */
export function parsePacksOpen(raw: unknown): Record<string, boolean> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw).filter(([k, v]) => /^[a-z][a-z-]{0,39}$/.test(k) && typeof v === "boolean").slice(0, 200);
  return entries.length ? Object.fromEntries(entries) as Record<string, boolean> : undefined;
}

export function parsePrefs(raw: string | null | undefined): Prefs {
  if (!raw) return DEFAULT_PREFS;
  if (raw === "dark" || raw === "light") return { ...DEFAULT_PREFS, mode: raw };
  try {
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      theme: THEMES.some((t) => t.id === p.theme) ? (p.theme as ThemeId) : DEFAULT_PREFS.theme,
      mode: p.mode === "light" ? "light" : "dark",
      intent: INTENTS.some((i) => i.id === p.intent) ? (p.intent as Intent) : null,
      features: { ...ALL, ...(p.features ?? {}) },
      ...(parseChecklist(p.checklist) ? { checklist: parseChecklist(p.checklist) } : {}),
      ...(p.mapView ? { mapView: parseMapView(p.mapView) } : {}),
      ...(isSparkMode(p.sparkMode) ? { sparkMode: p.sparkMode } : {}),
      ...(parsePacksOpen(p.packsOpen) ? { packsOpen: parsePacksOpen(p.packsOpen) } : {}),
    };
  } catch { return DEFAULT_PREFS; }
}
export function prefsForIntent(intent: Intent, mode?: Mode): Prefs {
  const i = INTENTS.find((x) => x.id === intent);
  if (!i) return { ...DEFAULT_PREFS, features: { ...ALL } };
  return { theme: DEFAULT_PREFS.theme, mode: mode ?? DEFAULT_PREFS.mode, intent, features: { ...i.features } };
}

/** Load only the chosen material's fonts; the default pair is already in the document head. */
const THEME_FONT_FAMILIES: Partial<Record<ThemeId, string>> = {
  hoard: "Cinzel:wght@400;600&family=EB+Garamond:ital,wght@0,400;0,600;1,400",
  void: "Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600",
  ink: "Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&family=Plus+Jakarta+Sans:wght@400;500;600;700",
  arcana: "Cormorant+Garamond:ital,wght@0,400;0,600;1,400&family=Manrope:wght@400;500;600;700",
  sage: "Fraunces:opsz,wght@9..144,400;9..144,600&family=DM+Sans:wght@400;500;600;700",
};
export function loadThemeFonts(theme: ThemeId) {
  const families = THEME_FONT_FAMILIES[theme];
  if (!families || document.getElementById(`theme-fonts-${theme}`)) return;
  const link = document.createElement("link");
  link.id = `theme-fonts-${theme}`;
  link.rel = "stylesheet";
  link.media = "print";
  link.onload = () => { link.media = "all"; };
  link.href = `https://fonts.googleapis.com/css2?family=${families}&display=swap`;
  document.head.appendChild(link);
}

export function applyPrefs(p: Prefs) {
  loadThemeFonts(p.theme);
  const el = document.documentElement;
  el.classList.toggle("dark", p.mode === "dark");
  el.dataset.theme = p.theme;
  el.dataset.spark = p.features.spark ? "on" : "off";
  try { localStorage.setItem("ek-prefs", JSON.stringify(p)); } catch { /* ignore */ }
}
export function cachedPrefs(): Prefs {
  try { return parsePrefs(localStorage.getItem("ek-prefs") ?? localStorage.getItem("ek-theme")); } catch { return DEFAULT_PREFS; }
}
