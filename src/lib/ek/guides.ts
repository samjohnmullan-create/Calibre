export type GuideSlug = "build-a-fantasy-world" | "map-a-fantasy-kingdom" | "organise-lore";

export interface Guide {
  slug: GuideSlug;
  title: string;
  seoTitle: string;
  description: string;
  intro: string;
  steps: { title: string; body: string }[];
}

export const GUIDES: Guide[] = [
  {
    slug: "build-a-fantasy-world",
    title: "How to build a fantasy world, step by step",
    seoTitle: "How to Build a Fantasy World: Step-by-Step Guide | Forge & Ink",
    description: "A practical guide to building a fantasy world: start small, define cultures, history and places, and keep every fact connected in one worldbuilding tool.",
    intro: "Great fantasy worlds are rarely built all at once. They grow from a few strong ideas that connect to each other. This guide walks through a simple order of work, and shows how Forge & Ink keeps every piece in one place.",
    steps: [
      { title: "Start with one spark", body: "Write down the single idea that makes your world different: a shattered moon, a dying god, a kingdom built on a dragon's back. In Forge & Ink, create a world and a first lore entry for it. You can switch sections such as maps, calendars or writing on and off later, so you never have to plan everything up front." },
      { title: "Define the peoples who live there", body: "Cultures drive conflict and story. Civilisation, species and character entries in Forge & Ink use a culture blueprint covering appearance, diet, traditions, magic and level of advancement. Fill in what you know; Spark, the built-in AI assistant, can suggest the empty traits for you to review." },
      { title: "Place it on a map", body: "Geography explains where people live, trade and fight. Import a map you drew, or create one in the Atlas, then pin settlements, regions and landmarks to your lore entries so names stay in sync everywhere." },
      { title: "Give it a history", body: "Create a custom calendar with your own months, weekdays and eras, then add events with start and end years. The timeline lets you filter by era and see what happened when." },
      { title: "Connect everything", body: "Link rulers to kingdoms, characters to factions and towns to roads. Relationships in Forge & Ink are typed and can change over time, so an alliance in year 300 can become a war in year 412 without losing either fact." },
      { title: "Review and fill the gaps", body: "Once entries are written, run a Spark lore review. It points out @links you missed, possible contradictions with your map and related entries worth creating. Suggestions stay drafts until you approve them." },
    ],
  },
  {
    slug: "map-a-fantasy-kingdom",
    title: "How to map a fantasy kingdom",
    seoTitle: "How to Map a Fantasy Kingdom: Interactive Map Guide | Forge & Ink",
    description: "Learn how to map a fantasy kingdom: set the scale, mark borders, towns and roads, and zoom from world maps into detailed regional maps that stay linked to your lore.",
    intro: "A kingdom map does more than look good. It tells you how far armies march, where trade flows and why borders sit where they do. Here is a practical way to map one, using Forge & Ink's interactive Atlas.",
    steps: [
      { title: "Choose your base map", body: "Upload an existing map image or sketch one with stamps and let Spark render it in a consistent style. Imported maps are never repainted, so your artwork stays yours." },
      { title: "Set the scale", body: "Tell Forge & Ink how wide your world is. Distances, travel times and region sizes are then calculated for you, and Spark uses that scale when it suggests places." },
      { title: "Draw land and borders", body: "Trace coastlines from the map image, then slice the land into regions. Political borders can reuse those regional boundaries, show the ruling group's banner and mark contested areas with their claimants." },
      { title: "Add towns, landmarks and roads", body: "Every pin points to a lore entry, so renaming a city updates it everywhere. Roads are entries too, with their own connections, distances and notes." },
      { title: "Zoom into regions", body: "Select an area to create a detailed child map. Towns and roads you add while zoomed in also appear on the wider map in the right position, without duplicating anything." },
      { title: "Layer the details", body: "Switch on lenses for climate, biomes, economy or fog of war. Climate follows your equator and poles, so deserts and tundra land where they make sense." },
    ],
  },
  {
    slug: "organise-lore",
    title: "How to organise lore for a novel or campaign",
    seoTitle: "How to Organise Lore for a Novel or RPG Campaign | Forge & Ink",
    description: "Keep your worldbuilding lore organised for a novel or tabletop campaign: one entry per fact, tags, links, timelines, secrets for players and chapters linked to your codex.",
    intro: "Lore scattered across notebooks, documents and chat logs is hard to trust. Whether you are writing a novel or running a tabletop campaign, the fix is the same: one home for each fact, linked to everything that uses it.",
    steps: [
      { title: "One entry per thing", body: "Give every character, place, faction, artefact and event its own entry. Forge & Ink uses type-specific pages, so a dragon, a city and a sword each get the fields that matter to them." },
      { title: "Tag and link as you write", body: "Add tags and @links inside entries. Each page then shows where else it appears, so you can jump from a ruler to their kingdom to the battle that ended their reign." },
      { title: "Bring in what you already have", body: "Import JSON, Markdown, text or Word (.docx) files. Spark Smart Import turns long documents into draft entries you review before anything is saved, with a coin price shown up front based on length." },
      { title: "Keep secrets from readers and players", body: "Mark sections or map markers as secret. Viewers you invite won't see them, which makes Forge & Ink useful as a GM screen as well as a codex." },
      { title: "Write against your canon", body: "The Writing Studio stores books and chapters whose point-of-view character, setting and year link back to your lore, so you can check continuity while you draft." },
      { title: "Share and back up", body: "Invite collaborators as editors or viewers, and export your world as a JSON backup or a Markdown codex whenever you like." },
    ],
  },
];

export const guideBySlug = (slug: GuideSlug) => GUIDES.find((g) => g.slug === slug)!;
