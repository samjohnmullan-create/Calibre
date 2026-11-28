/** Field Guide content: short, practical chapters that match the app's real labels. Rules in guide.ts. */
import type { LucideIcon } from "lucide-react";
import { BookOpen, Compass, Map as MapIcon, ScrollText, Clock, Network, PenLine, Users, ArrowDownUp, Keyboard } from "lucide-react";
import { SparkIcon } from "@/components/ek/SparkIcon";
import type { FeatureId } from "./theme";
import type { GuideChapterId } from "./guide";

export type GuideLinkTo = "/p/$projectId" | "/p/$projectId/atlas" | "/p/$projectId/atlas/import" | "/p/$projectId/lore" | "/p/$projectId/timeline" | "/p/$projectId/relationships" | "/p/$projectId/write" | "/p/$projectId/settings" | "/coins";
export interface GuideLink { label: string; to: GuideLinkTo }
export interface GuideSection { title: string; body: string; steps?: string[] }
export interface GuideChapter {
  id: GuideChapterId; title: string; icon: LucideIcon | typeof SparkIcon; minutes: number; feature?: FeatureId;
  summary: string; flow: string[]; sections: GuideSection[]; tips?: string[]; links: GuideLink[];
}
export interface Shortcut { keys: string[]; action: string }

export const SHORTCUTS: Shortcut[] = [
  { keys: ["Ctrl / ⌘", "K"], action: "Search your world" },
  { keys: ["?"], action: "Open this Field Guide" },
  { keys: ["@"], action: "Link an entry while writing lore or a chapter" },
  { keys: ["Enter"], action: "Finish the shape you're drawing on a map" },
  { keys: ["Esc"], action: "Cancel drawing and return to Select" },
  { keys: ["Ctrl / ⌘", "Z"], action: "Undo a map change" },
  { keys: ["Ctrl / ⌘", "Shift", "Z"], action: "Redo a map change" },
];

export const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: "start", title: "Finding your way", icon: Compass, minutes: 2,
    summary: "Home, search, quick capture and choosing which sections you see.",
    flow: ["Capture", "Search", "Organise"],
    sections: [
      { title: "Your world's home", body: "Home shows what you edited recently, your top map, timeline highlights and favourites. Use Capture an idea to jot a thought down — it's saved as an Idea entry you can sort later in Lore." },
      { title: "Search everything", body: "Press Ctrl K (⌘ K on a Mac) or tap the search icon to jump to any entry by name." },
      { title: "Choose your sections", body: "Lore is always on. Switch the Atlas, Timeline, Relationships, Writing Studio and Spark on or off in Settings & export under Workspace sections. Turning one off hides it — your work stays saved and returns when you switch it back on." },
      { title: "Themes and worlds", body: "Pick a material theme and light or dark mode from Theme in the sidebar, or More on a phone. Switch worlds from the world name at the top of the sidebar, or tap the Forge & Ink logo to see them all." },
    ],
    links: [{ label: "Open Settings & export", to: "/p/$projectId/settings" }],
  },
  {
    id: "lore", title: "Lore & @ links", icon: ScrollText, minutes: 3,
    summary: "One entry for every person, place, group and idea — linked, never duplicated.",
    flow: ["Create", "Fill in", "@ link", "Relate"],
    sections: [
      { title: "Create an entry", body: "Choose New entry, pick a type — character, region, settlement, faction, artefact, event and many more — and give it a name. Everything else can wait." },
      { title: "Details that fit the type", body: "Each type asks its own questions: a region about terrain and resources, a character about appearance and motives, a road about its surface and hazards. Fill in only what you know; empty fields stay out of the way." },
      { title: "Link with @", body: "In any entry or chapter, type @ and start a name to link it. If it doesn't exist yet, choose to create it right there — you never lose your place." },
      { title: "One entry, everywhere", body: "A town is a single entry however many maps and chapters mention it. Rename it once and the new name shows everywhere. Each entry lists where it's mentioned under Mentioned in." },
      { title: "Organise your encyclopedia", body: "Star favourites, add tags, and switch Lore to Tree view to nest places using “located within” relationships." },
    ],
    tips: ["Use the Secret / spoiler block in the text toolbar for twists you're not ready to reveal."],
    links: [{ label: "Go to Lore", to: "/p/$projectId/lore" }],
  },
  {
    id: "atlas", title: "Atlas & maps", icon: MapIcon, minutes: 4, feature: "atlas",
    summary: "Import or create maps, nest them inside each other and draw places that open their lore.",
    flow: ["Import", "Calibrate", "Draw", "Link lore"],
    sections: [
      { title: "Bring in a map", body: "Choose Import to upload a PNG, JPG, WebP or SVG (up to 25 MB) from Inkarnate, Wonderdraft, Procreate, a scan — anything. Or choose Create map and Spark paints one from your lore." },
      { title: "View and Edit", body: "Maps open for reading in View mode. Tap View on the toolbar to switch to Edit, where you can add markers, draw areas and routes, place labels and reshape outlines." },
      { title: "Draw and link", body: "Tap to place points. Tap the first point to close an area, press Enter to finish a route, and Esc to cancel. Link any shape to a lore entry and its card opens right on the map." },
      { title: "Layers and lenses", body: "Layers group your overlays — show, hide, lock or fade them from the Layers button. The lenses along the top (Political, Climate & land, Economy & trade, Arcana, Fog of war) show only what matters for that view. Tools appear only when the active layer can use them." },
      { title: "Nested maps and real distance", body: "From Map settings, import a more detailed map inside the current one and calibrate it by matching landmarks. Set your world's width once and every scale bar, road length and travel time follows." },
      { title: "Roads between towns", body: "Routes become road entries of their own. A road's card lists the towns along it in order, with distances and walking times, and can record those connections in your lore." },
      { title: "Grid references", body: "Tap Grid and sky beside the zoom buttons and switch on Show grid. Columns are lettered and rows numbered, so every spot has a short reference such as D4 — easy to say at the table or note in a session log. A selected place shows its square, lore pages list it, and a zoomed-in map shows which squares of the wider map it covers." },
      { title: "Live sky", body: "The same button animates the sky: great weather systems from far out, clouds closer in and birds up close. Rain, snow, fog or ash follow each region's climate — from its biome, and from latitude once you set it under Climate & land. It is only on your screen, rests while you draw, and stays off if your device asks for reduced motion." },
      { title: "Continents and borders", body: "Under Spark, Name & place continents reads the map and links each outlined landmass to the continent it shows; continents that share one landmass each get their own outline along its coast. Re-check continent links proposes corrections when a link looks wrong, and Outline missing land traces any coast that was missed. Every suggestion waits for you to accept it." },
      { title: "Biomes of your own", body: "A biome entry can be any kind of land you name. Its Biome profile sets the colour maps use for it and the climate that drives its weather; Spark can fill the gaps from what you've written. New world maps plan a place for it and offer its outline for review." },
    ],
    tips: ["The calendar button on a map shows your world in a chosen year — overlays with start and end years appear only in their period.", "Towns added on a zoomed-in map also show on the wider map above it."],
    links: [{ label: "Go to the Atlas", to: "/p/$projectId/atlas" }, { label: "Import a map", to: "/p/$projectId/atlas/import" }],
  },
  {
    id: "timeline", title: "Timeline & calendars", icon: Clock, minutes: 2, feature: "timeline",
    summary: "Your own calendar, named eras and every dated moment in one place.",
    flow: ["Calendar", "Eras", "Events"],
    sections: [
      { title: "Add events", body: "On the Timeline, type an event name with a year and an optional end year. Any lore entry with a year appears too — a ruler's reign, a city's founding, a war." },
      { title: "Your own calendar", body: "Under Calendar & eras, name your calendar and set a year label (such as AR), your months and their lengths, and your weekdays." },
      { title: "Eras", body: "Add named ages, each with its own colour. They band across the top of the timeline — tap one to show only that era." },
      { title: "History everywhere", body: "Maps and Relationships use the same years, so borders, alliances and rulers can change over time." },
    ],
    links: [{ label: "Go to the Timeline", to: "/p/$projectId/timeline" }],
  },
  {
    id: "relationships", title: "Relationships", icon: Network, minutes: 2, feature: "relationships",
    summary: "Families, alliances, rivalries and rulers — as a web, a tree or a list.",
    flow: ["Connect", "Explore"],
    sections: [
      { title: "Add connections", body: "Open any entry and use its Relationships panel to link it to another: allies, rivals, members, rulers, parents and more. Give a link years and it starts and ends with your history." },
      { title: "Web, Family tree, List", body: "The Relationships page shows every link as a web you can zoom and drag, a family tree built from parent and marriage links, or a simple list." },
      { title: "Focus", body: "Tap a relationship type to show only that kind, or enter a year in As of year to see who was connected then." },
    ],
    links: [{ label: "Go to Relationships", to: "/p/$projectId/relationships" }],
  },
  {
    id: "write", title: "Writing Studio", icon: PenLine, minutes: 3, feature: "write",
    summary: "Books written chapter by chapter, with your world docked beside the page.",
    flow: ["Book", "Chapter", "@ lore", "Export"],
    sections: [
      { title: "Books and chapters", body: "Start a book, add chapters and reorder them with the arrows. Mark each one Outline, Draft, Revising or Final as it grows." },
      { title: "Anchor scenes in your world", body: "Set each chapter's point of view, setting and in-world year. The lore docket beside the page shows those entries and everyone you @ mention." },
      { title: "Goals and focus", body: "Give a book a word goal to track progress, and use focus mode to hide everything but the page." },
      { title: "Take it with you", body: "Download your manuscripts as Markdown from Settings & export." },
    ],
    links: [{ label: "Open the Writing Studio", to: "/p/$projectId/write" }],
  },
  {
    id: "spark", title: "Spark AI", icon: SparkIcon, minutes: 3, feature: "spark",
    summary: "An assistant that drafts maps, art and lore from what you've written — you decide what stays.",
    flow: ["Ask", "Review", "Keep"],
    sections: [
      { title: "What Spark can do", body: "Look for the flame button:", steps: [
        "Create maps from your lore and detail a region into its own map",
        "Suggest places that belong on a map",
        "Review an entry to organise notes, find @ links and suggest related entries",
        "Design group banners, character figures and clothing",
        "Turn pasted notes into entries with Smart Import",
        "Help with a chapter you're writing",
      ] },
      { title: "You stay in charge", body: "Spark only drafts. Nothing becomes part of your world until you review and accept it, and it fills empty details rather than overwriting what you've written." },
      { title: "Coins", body: "Each Spark action costs coins, and the price is on the button before you tap. If Spark can't finish, your coins come back. Check your balance and top up on the Coins page." },
      { title: "Fair use", body: "There's an hourly limit on Spark actions. If you reach it, Spark rests for a little while." },
    ],
    links: [{ label: "Open Coins", to: "/coins" }, { label: "Try a review in Lore", to: "/p/$projectId/lore" }],
  },
  {
    id: "share", title: "Sharing & secrets", icon: Users, minutes: 2,
    summary: "Invite co-writers and players, and keep spoilers away from viewers.",
    flow: ["Invite", "Choose a role", "Hide secrets"],
    sections: [
      { title: "Invite people", body: "In Settings & export under Collaborators, create an invite link. Each link works once and lasts 7 days. How many people you can invite depends on your plan." },
      { title: "Roles", body: "Editors add and change lore and maps. Viewers read and explore — maps always open for them in View mode." },
      { title: "Keep secrets", body: "Tap Hide from viewers on an entry or a map pin and viewers can't see it at all. Secret / spoiler blocks inside an entry's text are hidden from viewers too." },
    ],
    links: [{ label: "Manage collaborators", to: "/p/$projectId/settings" }],
  },
  {
    id: "import", title: "Import & export", icon: ArrowDownUp, minutes: 2,
    summary: "Bring worlds in from backups, Markdown or other tools, and take everything with you.",
    flow: ["Export", "Import", "Review"],
    sections: [
      { title: "Bring a world in", body: "On your worlds list, Import world turns a Forge & Ink backup into a new world. Inside a world, the Import section of Settings & export takes a backup, Markdown files, or notes for Smart Import." },
      { title: "From World Anvil and other tools", body: "Export your articles as text or Markdown. Import the Markdown files directly, or paste the text into Smart Import and Spark drafts entries and relationships for you to check before anything is saved." },
      { title: "Smart Import pricing", body: "Smart Import is priced by length — every 3,000 words is one Spark action — and the price appears on the button as you paste." },
      { title: "Back up", body: "From Settings & export, download a full backup (JSON), your lore as Markdown with [[wikilinks]] for Obsidian, or your manuscripts." },
    ],
    links: [{ label: "Open Settings & export", to: "/p/$projectId/settings" }],
  },
  {
    id: "shortcuts", title: "Shortcuts", icon: Keyboard, minutes: 1,
    summary: "Keys that save time on a keyboard.",
    flow: [],
    sections: [],
    links: [],
  },
];

export const GUIDE_ICON = BookOpen;

export function chapterById(id: GuideChapterId) {
  return GUIDE_CHAPTERS.find((c) => c.id === id) ?? GUIDE_CHAPTERS[0];
}
/** Chapters for switched-on sections; general chapters always show. */
export function visibleChapters(features: Partial<Record<FeatureId, boolean>>) {
  return GUIDE_CHAPTERS.filter((c) => !c.feature || features[c.feature] !== false);
}
/** Search chapter titles, summaries, sections, tips and shortcuts. */
export function searchGuide(chapters: readonly GuideChapter[], query: string) {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  const has = (t: string) => t.toLocaleLowerCase().includes(q);
  const hits: { chapter: GuideChapter; section: GuideSection | null }[] = [];
  for (const c of chapters) {
    const sections = c.sections.filter((s) => has(s.title) || has(s.body) || (s.steps ?? []).some(has));
    if (sections.length) sections.forEach((s) => hits.push({ chapter: c, section: s }));
    else if (has(c.title) || has(c.summary) || (c.tips ?? []).some(has) || (c.id === "shortcuts" && SHORTCUTS.some((s) => has(s.action)))) hits.push({ chapter: c, section: null });
  }
  return hits;
}
